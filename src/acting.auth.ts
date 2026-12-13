// spec/dispute.md, "A dispute starts as a blank draft"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"
// The one module that says who sent an event to a dispute. `actingAs` reads the skeleton's `x-acting-as` header and is
// kept for the demo and skeleton paths (tickets 01-02). Real accounts use the local-first emulator below: email and
// password with PBKDF2 hashes, a verification token shown only in the localhost-gated dev inbox, and a random session
// token stored hashed server-side behind an HttpOnly cookie. No email is sent anywhere.
import { type Sender, authenticated } from "../gen/_machine.ts"
import type { Actor } from "../gen/submissions.ts"
import { parseSender } from "../gen/dispute.ts"
import type { StorageAdapter } from "./documents.ts"
import { base64ToBytes, bytesToBase64 } from "./documents.ts"

/** The header the skeleton reads the acting party from. */
export const ACTING_AS = "x-acting-as"

/** The sender named by the skeleton's `x-acting-as` header, or undefined for a value that names nobody. @throws {never} */
export function actingAs(header: string | null): Sender<Actor> | undefined {
  const by = parseSender(header)
  return by === undefined ? undefined : authenticated(by)
}

/** The signed-in user as the filing paths see it: never a password, salt, or token. A reviewer is a local dev role only (ticket 11 assigns neutrals from the roster). */
export interface SessionUser {
  readonly id: string
  readonly email: string
  readonly emailVerified: boolean
  readonly role: "party" | "reviewer"
}

/** One entry of the local dev inbox: the verification link a real provider would email, shown only on localhost. */
export interface DevInboxEntry {
  readonly email: string
  readonly token: string
  readonly expiresAtMs: number
}

export type AuthResult =
  | { readonly ok: true; readonly user: SessionUser }
  | { readonly ok: false; readonly message: string }

export type LoginResult =
  | { readonly ok: true; readonly user: SessionUser; readonly token: string }
  | { readonly ok: false; readonly message: string }

interface UserRecord {
  readonly id: string
  readonly email: string
  readonly salt: string
  readonly passwordHash: string
  readonly iterations: number
  emailVerified: boolean
  role?: "party" | "reviewer"
  verifyTokenHash?: string
  verifyExpiresAtMs?: number
}

interface SessionRecord {
  readonly userId: string
  readonly email: string
  readonly expiresAtMs: number
}

interface InboxRecord {
  readonly email: string
  readonly token: string
  readonly expiresAtMs: number
}

/** The session cookie's name. */
export const SESSION_COOKIE = "judicalink-session"

/** How long a verification token and a session live, in milliseconds. */
export const VERIFY_MS = 24 * 60 * 60 * 1000
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000

const ITERATIONS = 100000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const INBOX_KEY = "devInbox"

/** The email as accounts key it: trimmed and lower-cased, or undefined where it is not an email address. */
export function normalizeEmail(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : undefined
}

function sha256Hex(text: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""),
  )
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

function randomToken(): string {
  return randomHex(32)
}

async function passwordHash(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256)
  return new Uint8Array(bits)
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length === b.length ? 0 : 1
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

const userKey = (email: string) => `user:${email}`
const sessionKey = (tokenHash: string) => `session:${tokenHash}`
const verifyKey = (tokenHash: string) => `verify:${tokenHash}`
const inboxKey = (tokenHash: string) => `inbox:${tokenHash}`

async function userByEmail(store: StorageAdapter, email: string): Promise<UserRecord | undefined> {
  const raw = await store.get(userKey(email))
  return raw === undefined ? undefined : (JSON.parse(raw) as UserRecord)
}

const publicUser = (record: UserRecord): SessionUser => ({ id: record.id, email: record.email, emailVerified: record.emailVerified, role: record.role ?? "party" })

/** Promotes a local account to the dev reviewer role (the seam ticket 11 replaces with roster assignment), or undefined when no such account exists. */
export async function makeLocalReviewer(store: StorageAdapter, rawEmail: unknown): Promise<SessionUser | undefined> {
  const email = normalizeEmail(rawEmail)
  if (email === undefined) return undefined
  const record = await userByEmail(store, email)
  if (record === undefined) return undefined
  const promoted: UserRecord = { ...record, role: "reviewer" }
  await store.put(userKey(email), JSON.stringify(promoted))
  return publicUser(promoted)
}

/** Creates an unverified account: the password is PBKDF2-hashed with a fresh salt, and a verification token is left in the dev inbox. */
export async function signUp(store: StorageAdapter, rawEmail: unknown, password: unknown, nowMs: number): Promise<AuthResult> {
  const email = normalizeEmail(rawEmail)
  if (email === undefined) return { ok: false, message: "Enter a valid email address." }
  if (typeof password !== "string" || password.length < 8) return { ok: false, message: "Choose a password of at least 8 characters." }
  if (password.length > 200) return { ok: false, message: "Choose a shorter password." }
  if ((await userByEmail(store, email)) !== undefined) return { ok: false, message: "An account with this email already exists. Sign in instead." }
  const salt = crypto.getRandomValues(new Uint8Array(16)) as Uint8Array<ArrayBuffer>
  const hash = await passwordHash(password, salt, ITERATIONS)
  const token = randomToken()
  const tokenHash = await sha256Hex(token)
  const record: UserRecord = {
    id: randomHex(16),
    email,
    salt: bytesToBase64(salt),
    passwordHash: bytesToBase64(hash),
    iterations: ITERATIONS,
    emailVerified: false,
    verifyTokenHash: tokenHash,
    verifyExpiresAtMs: nowMs + VERIFY_MS,
  }
  await store.put(userKey(email), JSON.stringify(record))
  await store.put(verifyKey(tokenHash), email)
  const entry: InboxRecord = { email, token, expiresAtMs: nowMs + VERIFY_MS }
  await store.put(inboxKey(tokenHash), JSON.stringify(entry))
  const index = JSON.parse((await store.get(INBOX_KEY)) ?? "[]") as string[]
  await store.put(INBOX_KEY, JSON.stringify([...index, tokenHash]))
  return { ok: true, user: publicUser(record) }
}

/** Marks the account the token names as verified, and spends the token. */
export async function verifyEmailToken(store: StorageAdapter, token: unknown, nowMs: number): Promise<AuthResult> {
  if (typeof token !== "string" || token.length === 0 || token.length > 256) return { ok: false, message: "This verification link is not valid." }
  const tokenHash = await sha256Hex(token)
  const email = await store.get(verifyKey(tokenHash))
  if (email === undefined) return { ok: false, message: "This verification link is not valid or has already been used." }
  const record = await userByEmail(store, email)
  if (record === undefined || record.verifyTokenHash !== tokenHash || (record.verifyExpiresAtMs ?? 0) <= nowMs) {
    return { ok: false, message: "This verification link has expired. Sign up again or ask for a new link." }
  }
  const verified: UserRecord = { ...record, emailVerified: true, verifyTokenHash: undefined, verifyExpiresAtMs: undefined }
  await store.put(userKey(email), JSON.stringify(verified))
  await store.delete(verifyKey(tokenHash))
  await store.delete(inboxKey(tokenHash))
  const index = (JSON.parse((await store.get(INBOX_KEY)) ?? "[]") as string[]).filter((hash) => hash !== tokenHash)
  await store.put(INBOX_KEY, JSON.stringify(index))
  return { ok: true, user: publicUser(verified) }
}

/** Checks the password and opens a session: the token returned here is the only copy, stored hashed server-side. */
export async function logIn(store: StorageAdapter, rawEmail: unknown, password: unknown, nowMs: number): Promise<LoginResult> {
  const email = normalizeEmail(rawEmail)
  const candidate = typeof password === "string" && password.length <= 200 ? password : ""
  if (email === undefined || candidate === "") return { ok: false, message: "Email or password is incorrect." }
  const record = await userByEmail(store, email)
  const salt = record === undefined ? new Uint8Array(16) : base64ToBytes(record.salt)
  const hash = await passwordHash(candidate, salt, record?.iterations ?? ITERATIONS)
  if (record === undefined || !sameBytes(hash, base64ToBytes(record.passwordHash))) {
    return { ok: false, message: "Email or password is incorrect." }
  }
  const token = randomToken()
  const session: SessionRecord = { userId: record.id, email: record.email, expiresAtMs: nowMs + SESSION_MS }
  await store.put(sessionKey(await sha256Hex(token)), JSON.stringify(session))
  return { ok: true, user: publicUser(record), token }
}

/** The account an email names, as a signed-in user, or undefined where no such account exists. */
export async function accountUser(store: StorageAdapter, email: string): Promise<SessionUser | undefined> {
  const record = await userByEmail(store, email.toLowerCase())
  return record === undefined ? undefined : publicUser(record)
}

/** The signed-in user a session token names, or undefined: an unknown or expired token names nobody. */
export async function sessionUser(store: StorageAdapter, token: string | undefined, nowMs: number): Promise<SessionUser | undefined> {
  if (token === undefined || token === "" || token.length > 256) return undefined
  const key = sessionKey(await sha256Hex(token))
  const raw = await store.get(key)
  if (raw === undefined) return undefined
  const session = JSON.parse(raw) as SessionRecord
  if (session.expiresAtMs <= nowMs) {
    await store.delete(key)
    return undefined
  }
  const record = await userByEmail(store, session.email)
  return record === undefined ? undefined : publicUser(record)
}

/** Ends the session the token names. */
export async function logOut(store: StorageAdapter, token: string | undefined): Promise<void> {
  if (token === undefined || token === "" || token.length > 256) return
  await store.delete(sessionKey(await sha256Hex(token)))
}

/** The dev inbox's contents, for the localhost-gated display only: no entry is ever sent anywhere. */
export async function devInbox(store: StorageAdapter): Promise<DevInboxEntry[]> {
  const index = JSON.parse((await store.get(INBOX_KEY)) ?? "[]") as string[]
  const entries: DevInboxEntry[] = []
  for (const tokenHash of index) {
    const raw = await store.get(inboxKey(tokenHash))
    if (raw !== undefined) entries.push(JSON.parse(raw) as InboxRecord)
  }
  return entries
}

/** The `by` sender a signed-in, verified user files as the claimant of their own dispute, or undefined before verification. */
export function claimantSender(user: SessionUser): Sender<Actor> | undefined {
  return user.emailVerified ? authenticated("Claimant") : undefined
}

/** The `Set-Cookie` value for a session token: HttpOnly, and Secure where the page was served over HTTPS. */
export function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure ? "; Secure" : ""}`
}

/** The cookie that ends a session. */
export function clearCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`
}

/** The session token a request's Cookie header carries, or undefined. */
export function parseSessionCookie(header: string | null): string | undefined {
  if (header === null) return undefined
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=")
    if (name === SESSION_COOKIE) return rest.join("=") || undefined
  }
  return undefined
}
