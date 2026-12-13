// spec/records.md, "Story: Seal the rejected proposal for a later tribunal"; spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"; spec/records.md, "Its hash is in the audit log"; spec/records.md, "The seal is timestamped by two independent authorities"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"; spec/dispute.md, "Story: Rounds, deadlines and release"
// The sealed record at the boundary (src/sealed.ts): a cost-penalty clause seals the rejected final
// proposal behind a salted hash timestamped by two authorities, anchors it on-chain only through a
// party's own wallet and only once finalized with exactly that hash, and releases it only on a joint
// request or a tribunal's order after the merits, after re-verifying the tokens and every anchor.
// Timestamp authorities, RPC readers and wallets are fakes at their network boundaries with recorded
// responses; no live timestamp, RPC or wallet call is made and nothing but the hash is sent anywhere.
import { describe, expect, it } from "vitest";
import { defaultTerms } from "../gen/clause.ts";
import {
  acknowledge,
  clock,
  deliver,
  draft,
  file,
  giveFailureNotice,
  initial as disputeInitial,
  join,
  pay,
  recordService,
  sign,
  startRun,
  type Dispute,
} from "../gen/dispute.ts";
import { EncryptedDocumentStore, kvAdapter, memoryAdapter, type StorageAdapter } from "../src/documents.ts";
import { boundSigner, canBindAnchorSigner } from "../gen/records.ts";
import { sampleFiling } from "../src/lifecycle.ts";
import {
  BrowserInjectedWallet,
  FakeEthereumWallet,
  FakeSolanaWallet,
  HttpChainAnchorReader,
  HttpTimestampAuthority,
  LocalFakeChainAnchorReader,
  LocalFakeTimestampAuthority,
  RecordedChainAnchorReader,
  SOLANA_MEMO_PROGRAM_ID,
  WalletStandardSolanaWallet,
  askToUnsealRecord,
  base58Decode,
  base58Encode,
  buildAnchorTransaction,
  buildEthereumAnchorTransaction,
  buildSolanaMemoInstruction,
  buildSolanaMemoTransaction,
  buildTimestampTokenBytes,
  mintSignedTimestampToken,
  recordAnchorVerified,
  saltedHashHex,
  sealRejectedProposal,
  sealedRecordView,
  timestampRequestImprintHex,
  timestampRequestNonceHex,
  unsealByTribunalOrder,
  unsealJointly,
  verifySealForRelease,
  verifyTimestampToken,
  type ChainAnchorReader,
  type SealedRecordPayload,
  type WalletStandardWalletLike,
} from "../src/sealed.ts";

const PROPOSAL_BYTES = `{"version":1,"merits":5000,"dealTerms":"SECRET-PROPOSAL-TEXT pay in full"}`;
const SALT = "00112233445566778899aabbccddeeff";
const ETH_FROM = "0x1111111111111111111111111111111111111111";
const GEN_TIME_MS = 1_700_000_000_000;
// Recorded-format authority fixtures: TimeStampResp bytes minted in RFC 5652/5754 shapes a
// timestamping authority may use (sha384WithRSAEncryption + SHA-384 messageDigest; ECDSA P-384
// ecdsa-with-SHA384), their synthetic certificates naming Sectigo and DigiCert (no claim that
// either authority signs in exactly these shapes in production), each carrying the extra signed
// attributes a real authority adds (signingTime, ESSCertIDv2) and a two-certificate chain.
// Provenance: minted offline with synthetic test keys for the fixed hash and nonces below; no
// live authority was called and no captured production response is claimed. Regenerate with
// mintSignedTimestampToken (realFormatExtras) if the shapes ever change.
const FIXTURE_HASH_HEX = "6a6051b35a7d26c4c1d576fe3ceadf5ac7a13fe425f1a68da7ce05411fc76d25";
const FIXTURE_SECTIGO_NONCE = "0a1b2c3d4e5f6071";
const FIXTURE_DIGICERT_NONCE = "1122334455667788";
const FIXTURE_SECTIGO_B64 = "MIIGNTADAgEAMIIGLAYJKoZIhvcNAQcCoIIGHTCCBhkCAQExDzANBglghkgBZQMEAgIFADB1BgsqhkiG9w0BCRABBKBmBGQwYgIBAQYJKwYBBAGGjR8BMDEwDQYJYIZIAWUDBAIBBQAEIGpgUbNafSbEwdV2/jzq31rHoT/kJfGmjafOBUEfx20lAgRlU/EAGA8yMDIzMTExNDIyMTMyMFoCCAobLD1OX2BxoIIDgDCCAbQwggGWoAMCAQICAQEwDQYJKoZIhvcNAQELBQAwEjEQMA4GA1UEAwwHU2VjdGlnbzAeFw0yMzExMTMyMjEzMjBaFw0zMzExMTQxMDEzMjBaMBIxEDAOBgNVBAMMB1NlY3RpZ28wggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCXm4f2aFUv6lhjo1VXij6+gy4LYIIE4FVI6Yz+4WQA63DGkSGHMarPLoFR3m7DqbOTOvwR/mfXkXrl8QAOiIijp17Gw7QKO4p5rxz9D33qPqBVuE6zYltsYB+6x9+ZfsUoKhJKmQ1w8dA0wvCzKWe55zvSUXe9uhVSdAtl5vX4WJPuzDLzRUUE5bUgIkV7kfGgsAbTvsGZbKCAdF08sU77bPydoK2rxyXcUJDEJ+muVZY3ByIEuCIwE4Xv/EORDyzpV65wonI06yNkio34qroxNDKoXe1Q9RanYuXITdNFRis8V5QFavGTPI4sVJ/Vv10SAkMuSohi7h21HpJzmvNPAgMBAAGjDzANMAsGA1UdDwQEAwIHgDANBgkqhkiG9w0BAQsFAAMJAAAAAAAAAAAAMIIBxDCCAaagAwIBAgIBATANBgkqhkiG9w0BAQsFADAaMRgwFgYDVQQDDA9FeGFtcGxlIFJvb3QgQ0EwHhcNMjMxMTEzMjIxMzIwWhcNMzMxMTE0MTAxMzIwWjAaMRgwFgYDVQQDDA9FeGFtcGxlIFJvb3QgQ0EwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCXm4f2aFUv6lhjo1VXij6+gy4LYIIE4FVI6Yz+4WQA63DGkSGHMarPLoFR3m7DqbOTOvwR/mfXkXrl8QAOiIijp17Gw7QKO4p5rxz9D33qPqBVuE6zYltsYB+6x9+ZfsUoKhJKmQ1w8dA0wvCzKWe55zvSUXe9uhVSdAtl5vX4WJPuzDLzRUUE5bUgIkV7kfGgsAbTvsGZbKCAdF08sU77bPydoK2rxyXcUJDEJ+muVZY3ByIEuCIwE4Xv/EORDyzpV65wonI06yNkio34qroxNDKoXe1Q9RanYuXITdNFRis8V5QFavGTPI4sVJ/Vv10SAkMuSohi7h21HpJzmvNPAgMBAAGjDzANMAsGA1UdDwQEAwIHgDANBgkqhkiG9w0BAQsFAAMJAAAAAAAAAAAAMYICBjCCAgICAQEwFzASMRAwDgYDVQQDDAdTZWN0aWdvAgEBMA0GCWCGSAFlAwQCAgUAoIHBMBoGCSqGSIb3DQEJAzENBgsqhkiG9w0BCRABBDA/BgkqhkiG9w0BCQQxMgQwbqqaAYIJtZ+FIeHZyXX9no4PbEcqZ6+8QsBz0dsrnOT9cvk3drWppZkVgi9lTtwqMBwGCSqGSIb3DQEJBTEPFw0yMzExMTQyMjEzMjBaMEQGCyqGSIb3DQEJEAIvMTUwMzAxMA0GCWCGSAFlAwQCAQUABCAHUgEHCbrv37TW8rl7jokuRUwkto5GNGNjLUCpAfoAAjANBgkqhkiG9w0BAQwFAASCAQA1kV4z+bWhB/cSWmBD309p822aJdjEkk+G3CoKzlflmvGpKBfLAlh/ygVjJLOUiMVm5hqLrmMx2GkUocPnBacBQFomqlo663FvbnNUg6/sjpNQLQCGUmySIilA70PPV2mLpaTePuxN4JeMm0TJ0HRkMj93752wPDP9rBU1N+nxdU6NNgHXX91r5NEDxVROXPdsy4K6M4r+9UwG5e0pqNYGCW1CItkWP8RFViSVmPLVST1F+FXTp8y/Ib7G79jHodVkSYLayg2Pfw/zAAFp/lCT8K5kbrLRpAYHvRQ8qaZ7juolwwVyxpNFm65TlzFI7gPcnIUag+cKIizYsHn6r87F";
const FIXTURE_DIGICERT_B64 = "MIIEPjADAgEAMIIENQYJKoZIhvcNAQcCoIIEJjCCBCICAQExDzANBglghkgBZQMEAgIFADB1BgsqhkiG9w0BCRABBKBmBGQwYgIBAQYJKwYBBAGGjR8BMDEwDQYJYIZIAWUDBAIBBQAEIGpgUbNafSbEwdV2/jzq31rHoT/kJfGmjafOBUEfx20lAgRlU/EAGA8yMDIzMTExNDIyMTMyMFoCCBEiM0RVZneIoIICJDCCAQcwgeqgAwIBAgIBATANBgkqhkiG9w0BAQsFADATMREwDwYDVQQDDAhEaWdpQ2VydDAeFw0yMzExMTMyMjEzMjBaFw0zMzExMTQxMDEzMjBaMBMxETAPBgNVBAMMCERpZ2lDZXJ0MHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEOC6iDusVjbu1iwlpam1hffuXOXJCCl8F/gYVibEVDRKO7bhHFY5eM1rxMbh85ZTVFifWuEuvg1F70sYvThGk4VFiFLr6T6md/M/6eH9bYryNT+Hwf4aDDvFOpXV9MLb7ow8wDTALBgNVHQ8EBAMCB4AwDQYJKoZIhvcNAQELBQADCQAAAAAAAAAAADCCARUwgfigAwIBAgIBATANBgkqhkiG9w0BAQsFADAaMRgwFgYDVQQDDA9FeGFtcGxlIFJvb3QgQ0EwHhcNMjMxMTEzMjIxMzIwWhcNMzMxMTE0MTAxMzIwWjAaMRgwFgYDVQQDDA9FeGFtcGxlIFJvb3QgQ0EwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAAQ4LqIO6xWNu7WLCWlqbWF9+5c5ckIKXwX+BhWJsRUNEo7tuEcVjl4zWvExuHzllNUWJ9a4S6+DUXvSxi9OEaThUWIUuvpPqZ38z/p4f1tivI1P4fB/hoMO8U6ldX0wtvujDzANMAsGA1UdDwQEAwIHgDANBgkqhkiG9w0BAQsFAAMJAAAAAAAAAAAAMYIBazCCAWcCAQEwGDATMREwDwYDVQQDDAhEaWdpQ2VydAIBATANBglghkgBZQMEAgIFAKCBwTAaBgkqhkiG9w0BCQMxDQYLKoZIhvcNAQkQAQQwPwYJKoZIhvcNAQkEMTIEMC3+/YHuynUR+EgMCGIZoJUWdBQ7E54i2MdkwrqKGaHmimRrNicI4TF9sfVXFdte/zAcBgkqhkiG9w0BCQUxDxcNMjMxMTE0MjIxMzIwWjBEBgsqhkiG9w0BCRACLzE1MDMwMTANBglghkgBZQMEAgEFAAQgYEd7Y9ajFmGlyqYL9W8Hc19e4VIcHO+C5DcoLP1LipYwDAYIKoZIzj0EAwMFAARnMGUCMQC5M+qbajzefJu0MmeFY/8FaFK9x9N2Gs+ITex42rBgL2vE5k4eYkOZP6DXAKMglUQCMDpvkOOgk039eXSaTEJgOI8h8+mVvON2YhErabfGyKK5y2m7D1yW9+Ro7/d1zfh0gw==";

const filingWith = (costPenalty: boolean) => ({ ...sampleFiling, terms: { ...defaultTerms, costPenalty } });

const delivered = (costPenalty: boolean): Dispute => {
  let state = file(disputeInitial, "Claimant", filingWith(costPenalty), "PersonSession");
  state = pay(state, "Claimant", "PersonSession");
  state = recordService(state, "Platform", "email", "respondent@example.test", 0, "dev-localhost inbox entry x (dev only)");
  state = acknowledge(state, "Respondent", "PersonSession");
  state = pay(state, "Respondent", "PersonSession");
  state = join(state, "Respondent");
  state = startRun(state, "Platform");
  state = draft(state, "Platform", 5, [1], 5);
  return deliver(state, "Platform");
};

const releasedByNotice = (costPenalty: boolean): Dispute => giveFailureNotice(delivered(costPenalty), "Claimant");
const releasedByDeadline = (costPenalty: boolean): Dispute => clock(delivered(costPenalty), "Platform", 31);

const settled = (): Dispute => {
  let state = sign(delivered(true), "Claimant", true, "PersonSession");
  state = sign(state, "Respondent", true, "PersonSession");
  return state;
};

const fakeAuthorities = (): readonly [LocalFakeTimestampAuthority, LocalFakeTimestampAuthority] => [
  new LocalFakeTimestampAuthority("LocalFakeTSA1", () => GEN_TIME_MS),
  new LocalFakeTimestampAuthority("LocalFakeTSA2", () => GEN_TIME_MS + 1000),
];

const newStore = (): { store: EncryptedDocumentStore; adapter: StorageAdapter } => {
  const adapter = memoryAdapter();
  return { store: new EncryptedDocumentStore(adapter), adapter };
};

const bindSigner = async (store: EncryptedDocumentStore, party: "Claimant" | "Respondent", chain: "Ethereum" | "Solana", signer: string): Promise<void> => {
  const normalized = chain === "Ethereum" ? signer.toLowerCase() : signer;
  const next = await store.applyRecordsEvent({ type: "bindAnchorSigner", party, chain, signer: normalized }, "Platform");
  if (boundSigner(next, party, chain) !== normalized) throw new Error("test signer binding was refused");
};

describe("the sealed record of a rejected proposal", () => {
  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"; spec/records.md, "Its hash is in the audit log"; spec/records.md, "The seal is timestamped by two independent authorities"
  it("seals on rejection under a cost-penalty clause, anchoring the salted hash and both authorities in the audit log, and sends only the hash to the authorities", async () => {
    const { store } = newStore();
    const authorities = fakeAuthorities();
    const outcome = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities, saltHex: SALT });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const expectedHash = await saltedHashHex(PROPOSAL_BYTES, SALT);
    expect(outcome.hashHex).toBe(expectedHash);
    expect(outcome.state.seal).toEqual({ tag: "Sealed" });
    expect(outcome.state.log).toContainEqual({ tag: "SealAnchored", hash: expectedHash });
    expect(outcome.state.log).toContainEqual({ tag: "Timestamped", hash: expectedHash, first: "LocalFakeTSA1", second: "LocalFakeTSA2" });
    expect(authorities[0].requests).toEqual([expectedHash]);
    expect(authorities[1].requests).toEqual([expectedHash]);
    const payload = await store.sealedRecord<SealedRecordPayload>();
    expect(payload?.saltHex).toBe(SALT);
    expect(payload?.tokens[0].authority).toBe("LocalFakeTSA1");
    expect(payload?.tokens[1].authority).toBe("LocalFakeTSA2");
    for (const token of payload?.tokens ?? []) expect(await verifyTimestampToken(token, expectedHash)).toBe(true);
    const guessedHash = await saltedHashHex(PROPOSAL_BYTES, "ffffffffffffffffffffffffffffffff");
    expect(guessedHash).not.toBe(expectedHash);
    const unsalted = await saltedHashHex(PROPOSAL_BYTES, SALT);
    expect(unsalted).toBe(expectedHash);
    const shaOnly = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PROPOSAL_BYTES))), (b) => b.toString(16).padStart(2, "0")).join("");
    expect(shaOnly).not.toBe(expectedHash);
    const view = await sealedRecordView(store);
    expect(view.exists).toBe(true);
    expect(view.hashHex).toBe(expectedHash);
    expect(view.tsaAuthorities).toEqual(["LocalFakeTSA1", "LocalFakeTSA2"]);
    expect(JSON.stringify(view)).not.toContain("SECRET-PROPOSAL-TEXT");
    expect(JSON.stringify(view)).not.toContain(SALT);
    expect(JSON.stringify(view)).not.toContain(payload?.tokens[0].tokenBase64);
  });

  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"
  it("seals when the deadline passes without acceptance", async () => {
    const { store } = newStore();
    const outcome = await sealRejectedProposal({
      store,
      dispute: releasedByDeadline(true),
      proposalBytes: PROPOSAL_BYTES,
      day: 31,
      authorities: fakeAuthorities(),
      saltHex: SALT,
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.state.closed).toBe(true);
    expect(outcome.state.accepted).toBe(false);
    expect(outcome.state.costPenalty).toBe(true);
  });

  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"
  it("creates no sealed record where the clause did not opt in, and asks no authority for a timestamp", async () => {
    const { store } = newStore();
    const authorities = fakeAuthorities();
    const outcome = await sealRejectedProposal({ store, dispute: releasedByNotice(false), proposalBytes: PROPOSAL_BYTES, day: 31, authorities, saltHex: SALT });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("no-cost-penalty");
    expect(outcome.state.seal).toEqual({ tag: "NoSeal" });
    expect(outcome.state.log.some((entry) => entry.tag === "SealAnchored")).toBe(false);
    expect(authorities[0].requests).toEqual([]);
    expect(authorities[1].requests).toEqual([]);
    expect(await store.sealedRecord()).toBeUndefined();
  });

  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"
  it("creates no sealed record where the proposal was accepted, and none while the dispute is still open", async () => {
    const acceptedStore = newStore().store;
    const authorities = fakeAuthorities();
    const acceptedOutcome = await sealRejectedProposal({ store: acceptedStore, dispute: settled(), proposalBytes: PROPOSAL_BYTES, day: 31, authorities, saltHex: SALT });
    expect(acceptedOutcome.ok).toBe(false);
    if (!acceptedOutcome.ok) expect(acceptedOutcome.reason).toBe("accepted");
    expect(authorities[0].requests).toEqual([]);

    const openStore = newStore().store;
    const openOutcome = await sealRejectedProposal({ store: openStore, dispute: delivered(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities, saltHex: SALT });
    expect(openOutcome.ok).toBe(false);
    if (!openOutcome.ok) expect(openOutcome.reason).toBe("not-closed");
    expect(authorities[0].requests).toEqual([]);
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"
  it("needs two different authorities, and refuses to seal where an authority returns no granted token for the hash", async () => {
    const { store } = newStore();
    const sameA = new LocalFakeTimestampAuthority("SameTSA", () => GEN_TIME_MS);
    const sameB = new LocalFakeTimestampAuthority("SameTSA", () => GEN_TIME_MS);
    const sameOutcome = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: [sameA, sameB], saltHex: SALT });
    expect(sameOutcome.ok).toBe(false);
    if (!sameOutcome.ok) expect(sameOutcome.reason).toBe("same-authority");
    expect(sameA.requests).toEqual([]);
    expect(sameB.requests).toEqual([]);

    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const wrongTokenBytes = buildTimestampTokenBytes(new Uint8Array(32).fill(7), GEN_TIME_MS, new TextEncoder().encode("recorded-signature"));
    const wrongAuthority = new HttpTimestampAuthority("RecordedTSA", "https://tsa.example.test/tsa", async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => wrongTokenBytes.slice().buffer as ArrayBuffer,
    }));
    const goodAuthority = new LocalFakeTimestampAuthority("LocalFakeTSA2", () => GEN_TIME_MS);
    const failedOutcome = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: [wrongAuthority, goodAuthority], saltHex: SALT });
    expect(failedOutcome.ok).toBe(false);
    if (!failedOutcome.ok) expect(failedOutcome.reason).toBe("timestamp-failed");
    expect(hashHex).toMatch(/^[0-9a-f]{64}$/);
    expect(await sealedRecordView(store)).toMatchObject({ exists: false });
    expect(await store.sealedRecord()).toBeUndefined();
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"
  it("sends an RFC 3161 request carrying only the imprint hash, and reads recorded granted responses back to the same hash", async () => {
    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const hashBytes = Uint8Array.from(Buffer.from(hashHex, "hex"));
    const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, false, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
    const seen: { url: string; body: Uint8Array; contentType: string | undefined }[] = [];
    const authority = new HttpTimestampAuthority("RecordedTSA", "https://tsa.example.test/tsa", async (url, init) => {
      seen.push({ url, body: Uint8Array.from(init.body), contentType: init.headers["content-type"] });
      const nonceHex = timestampRequestNonceHex(init.body) ?? "";
      const minted = await mintSignedTimestampToken({
        hashBytes,
        genTimeMs: GEN_TIME_MS,
        authorityName: "RecordedTSA",
        privateKey: pair.privateKey,
        publicSpki: spki,
        nonceBytes: Uint8Array.from(Buffer.from(nonceHex, "hex")),
      });
      return { ok: true, status: 200, arrayBuffer: async () => minted.slice().buffer as ArrayBuffer };
    });
    const token = await authority.requestTimestamp(hashHex);
    expect(token?.authority).toBe("RecordedTSA");
    expect(token?.imprintHashHex).toBe(hashHex);
    expect(token?.genTimeMs).toBe(GEN_TIME_MS);
    expect(token !== undefined && (await verifyTimestampToken(token, hashHex))).toBe(true);
    expect(token !== undefined && (await verifyTimestampToken(token, "0".repeat(64)))).toBe(false);
    if (token !== undefined) {
      const tamperedBytes = Buffer.from(token.tokenBase64, "base64");
      tamperedBytes[tamperedBytes.length - 20] = (tamperedBytes[tamperedBytes.length - 20] ?? 0) ^ 0xff;
      expect(await verifyTimestampToken({ ...token, tokenBase64: tamperedBytes.toString("base64") }, hashHex)).toBe(false);
    }
    expect(seen).toHaveLength(1);
    expect(seen[0]?.contentType).toBe("application/timestamp-query");
    expect(timestampRequestImprintHex(seen[0]?.body ?? new Uint8Array())).toBe(hashHex);
    const requestText = new TextDecoder().decode(seen[0]?.body);
    expect(requestText).not.toContain("SECRET-PROPOSAL-TEXT");
    expect(requestText).not.toContain("dispute");
    expect(requestText).not.toContain("Judicalink");
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("builds an Ethereum self-send and a Solana Memo carrying only the seal hash, and records each anchor only once its own query shows it finalized with that hash", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const hashHex = sealed.hashHex;

    const ethBuild = await buildAnchorTransaction(store, { party: "Claimant", chain: "Ethereum", ethereumFromAddress: ETH_FROM });
    expect(ethBuild.ok).toBe(true);
    if (ethBuild.ok) {
      expect(ethBuild.tx).toEqual({ chain: "Ethereum", from: ETH_FROM, to: ETH_FROM, value: "0x0", data: `0x${hashHex}` });
      expect(JSON.stringify(ethBuild.tx)).not.toContain("Judicalink");
      expect(JSON.stringify(ethBuild.tx)).not.toContain("SECRET-PROPOSAL-TEXT");
      expect(ethBuild.walletRoutes).toContain("injected wallet");
      expect(ethBuild.walletRoutes).toContain("WalletConnect");
      expect(ethBuild.suggestion).toContain("fresh wallet");
    }
    const solBuild = await buildAnchorTransaction(store, { party: "Respondent", chain: "Solana" });
    expect(solBuild.ok).toBe(true);
    if (solBuild.ok) {
      expect(solBuild.tx).toMatchObject({ chain: "Solana", programId: SOLANA_MEMO_PROGRAM_ID, dataText: hashHex });
      expect(JSON.stringify(solBuild.tx)).not.toContain("Judicalink");
      expect(solBuild.walletRoutes).toContain("wallet-standard wallet");
      expect(solBuild.walletRoutes).toContain("Mobile Wallet Adapter");
    }
    expect(buildEthereumAnchorTransaction({ hashHex, fromAddress: "not-an-address" })).toBeUndefined();
    expect(buildSolanaMemoInstruction("zz")).toBeUndefined();

    const fakeReader = new LocalFakeChainAnchorReader();
    const ethTx = buildEthereumAnchorTransaction({ hashHex, fromAddress: ETH_FROM });
    const solIx = buildSolanaMemoInstruction(hashHex);
    if (ethTx === undefined || solIx === undefined) throw new Error("anchor builds failed");
    const ethTxId = await new FakeEthereumWallet("injected", fakeReader).send(ethTx);
    const solFrom = base58Encode(new Uint8Array(32).fill(5));
    const solTxId = await new FakeSolanaWallet("wallet-standard", fakeReader, solFrom).send(solIx);
    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    await bindSigner(store, "Respondent", "Solana", solFrom);
    const ethRecorded = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId: ethTxId, expectedSigner: ETH_FROM }, fakeReader);
    expect(ethRecorded.ok).toBe(true);
    const solRecorded = await recordAnchorVerified(store, { party: "Respondent", chain: "Solana", txId: solTxId, expectedSigner: solFrom }, fakeReader);
    expect(solRecorded.ok).toBe(true);
    const view = await sealedRecordView(store);
    expect(view.anchors).toContainEqual({ chain: "Ethereum", party: "Claimant", tx: ethTxId, hash: hashHex });
    expect(view.anchors).toContainEqual({ chain: "Solana", party: "Respondent", tx: solTxId, hash: hashHex });
    expect(view.log).toContainEqual({ tag: "ChainAnchored", chain: "Ethereum", party: "Claimant", tx: ethTxId });
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("records no anchor from recorded RPC responses that are unfinalized or carry other data, by the platform's own read-only query", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const hashHex = sealed.hashHex;
    const ethTxId = `0x${"ab".repeat(32)}`;
    const solTxId = base58Encode(new Uint8Array(32).fill(9));

    const rpcFor = (inputHex: string, txBlock: string, finalizedBlock: string) =>
      new HttpChainAnchorReader(
        "https://eth.example.test/rpc",
        "https://sol.example.test/rpc",
        async (url, init) => {
          const body = JSON.parse(init.body) as { method?: string };
          const result =
            body.method === "eth_getTransactionByHash"
              ? { from: ETH_FROM, input: inputHex, blockNumber: txBlock }
              : body.method === "eth_getBlockByNumber"
                ? { number: finalizedBlock }
                : body.method === "getSignatureStatuses"
                  ? { value: [{ confirmationStatus: "finalized" }] }
                  : body.method === "getTransaction"
                    ? {
                        transaction: {
                          message: {
                            accountKeys: [base58Encode(new Uint8Array(32).fill(3)), SOLANA_MEMO_PROGRAM_ID],
                            instructions: [{ programIdIndex: 1, accounts: [], data: base58Encode(new TextEncoder().encode(hashHex)) }],
                          },
                        },
                      }
                    : null;
          void url;
          return { ok: true, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
        },
      );

    const unfinalized = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId: ethTxId, expectedSigner: ETH_FROM }, rpcFor(`0x${hashHex}`, "0x10", "0x05"));
    expect(unfinalized.ok).toBe(false);
    if (!unfinalized.ok) expect(unfinalized.reason).toBe("not-finalized");

    const wrongData = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId: ethTxId, expectedSigner: ETH_FROM }, rpcFor(`0x${"00".repeat(32)}`, "0x10", "0x12"));
    expect(wrongData.ok).toBe(false);
    if (!wrongData.ok) expect(wrongData.reason).toBe("data-mismatch");

    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    await bindSigner(store, "Respondent", "Solana", base58Encode(new Uint8Array(32).fill(3)));
    const goodEth = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId: ethTxId, expectedSigner: ETH_FROM }, rpcFor(`0x${hashHex}`, "0x10", "0x12"));
    expect(goodEth.ok).toBe(true);

    const goodSol = await recordAnchorVerified(
      store,
      { party: "Respondent", chain: "Solana", txId: solTxId, expectedSigner: base58Encode(new Uint8Array(32).fill(3)) },
      rpcFor(`0x${hashHex}`, "0x10", "0x12"),
    );
    expect(goodSol.ok).toBe(true);
    const view = await sealedRecordView(store);
    expect(view.anchors.filter((anchor) => anchor.chain === "Ethereum")).toHaveLength(1);
    expect(view.anchors.filter((anchor) => anchor.chain === "Solana")).toHaveLength(1);
  });

  // spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
  it("releases only on both parties' joint request, returning the sealed bytes after re-verification, and never on one party's ask", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    const reader: ChainAnchorReader = new RecordedChainAnchorReader({});

    const early = await unsealJointly(store, reader);
    expect(early.ok).toBe(false);

    const firstAsk = await askToUnsealRecord(store, "Claimant");
    expect(firstAsk.ok).toBe(true);
    const oneAsk = await unsealJointly(store, reader);
    expect(oneAsk.ok).toBe(false);
    if (!oneAsk.ok) expect(oneAsk.reason).toBe("not-ready");

    const secondAsk = await askToUnsealRecord(store, "Respondent");
    expect(secondAsk.ok).toBe(true);
    const released = await unsealJointly(store, reader);
    expect(released.ok).toBe(true);
    if (released.ok) {
      expect(released.reason).toBe("JointRequest");
      expect(released.proposalBytes).toBe(PROPOSAL_BYTES);
      expect(released.state.log).toContainEqual({ tag: "SealReleased", reason: "JointRequest" });
    }
    const view = await sealedRecordView(store);
    expect(view.released).toBe(true);
    expect(view.releaseReason).toBe("JointRequest");
    expect(view.proposalBytes).toBe(PROPOSAL_BYTES);
  });

  // spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
  it("releases on a tribunal's order only after the merits are decided, and anchoring's absence never blocks it", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByDeadline(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    const reader: ChainAnchorReader = new RecordedChainAnchorReader({});

    const beforeMerits = await unsealByTribunalOrder(store, reader, false);
    expect(beforeMerits.ok).toBe(false);
    if (!beforeMerits.ok) expect(beforeMerits.reason).toBe("merits-not-decided");
    expect((await sealedRecordView(store)).released).toBe(false);

    const released = await unsealByTribunalOrder(store, reader, true);
    expect(released.ok).toBe(true);
    if (released.ok) {
      expect(released.reason).toBe("TribunalOrder");
      expect(released.proposalBytes).toBe(PROPOSAL_BYTES);
      expect(released.state.log).toContainEqual({ tag: "SealReleased", reason: "TribunalOrder" });
    }
    expect((await sealedRecordView(store)).proposalBytes).toBe(PROPOSAL_BYTES);
  });

  // spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"; spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("never lets anchoring block a release: an anchor whose chain cannot be reached at re-check does not refuse it, and records nothing while unreachable", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const unavailableReader: ChainAnchorReader = {
      ethereumStatus: async () => ({ finalized: false, data: undefined, unavailable: true }),
      solanaStatus: async () => ({ finalized: false, data: undefined, unavailable: true }),
    };
    const txId = `0x${"cd".repeat(32)}`;
    const notRecorded = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, unavailableReader);
    expect(notRecorded.ok).toBe(false);
    if (!notRecorded.ok) expect(notRecorded.reason).toBe("rpc-unavailable");

    const fakeReader = new LocalFakeChainAnchorReader();
    const ethTx = buildEthereumAnchorTransaction({ hashHex: sealed.hashHex, fromAddress: ETH_FROM });
    if (ethTx === undefined) throw new Error("anchor build failed");
    const fakeTxId = await new FakeEthereumWallet("injected", fakeReader).send(ethTx);
    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    expect((await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId: fakeTxId, expectedSigner: ETH_FROM }, fakeReader)).ok).toBe(true);
    await askToUnsealRecord(store, "Claimant");
    await askToUnsealRecord(store, "Respondent");
    const released = await unsealJointly(store, unavailableReader);
    expect(released.ok).toBe(true);
  });

  // spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"; spec/records.md, "The seal is timestamped by two independent authorities"
  it("re-checks every recorded anchor and both timestamp tokens at release, and releases nothing where either no longer verifies", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const hashHex = sealed.hashHex;
    const fakeReader = new LocalFakeChainAnchorReader();
    const ethTx = buildEthereumAnchorTransaction({ hashHex, fromAddress: ETH_FROM });
    if (ethTx === undefined) throw new Error("anchor build failed");
    const txId = await new FakeEthereumWallet("wallet-connect", fakeReader).send(ethTx);
    await bindSigner(store, "Respondent", "Ethereum", ETH_FROM);
    expect((await recordAnchorVerified(store, { party: "Respondent", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, fakeReader)).ok).toBe(true);
    await askToUnsealRecord(store, "Claimant");
    await askToUnsealRecord(store, "Respondent");

    const staleReader = new RecordedChainAnchorReader({ ethereum: { [txId]: { finalized: false, data: `0x${hashHex}` } } });
    const staleVerification = await verifySealForRelease(store, staleReader);
    expect(staleVerification.tokensVerified).toBe(true);
    expect(staleVerification.anchorsVerified).toBe(false);
    const staleRelease = await unsealJointly(store, staleReader);
    expect(staleRelease.ok).toBe(false);
    if (!staleRelease.ok) expect(staleRelease.reason).toBe("anchors-unverified");
    expect((await sealedRecordView(store)).released).toBe(false);

    const payload = await store.sealedRecord<SealedRecordPayload>();
    if (payload === undefined) throw new Error("payload missing");
    await store.putSealedRecord({ ...payload, proposalBytes: `${PROPOSAL_BYTES} tampered` });
    const tamperedVerification = await verifySealForRelease(store, fakeReader);
    expect(tamperedVerification.tokensVerified).toBe(false);
    const tamperedRelease = await unsealJointly(store, fakeReader);
    expect(tamperedRelease.ok).toBe(false);
    if (!tamperedRelease.ok) expect(tamperedRelease.reason).toBe("tokens-unverified");
    expect((await sealedRecordView(store)).released).toBe(false);
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("credits an anchor to the wallet that sent it, never to whoever records it first", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const txId = `0x${"ef".repeat(32)}`;
    const reader = new RecordedChainAnchorReader({ ethereum: { [txId]: { finalized: true, data: `0x${sealed.hashHex}`, signer: ETH_FROM } } });
    const wrongClaim = await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId, expectedSigner: "0x2222222222222222222222222222222222222222" }, reader);
    expect(wrongClaim.ok).toBe(false);
    if (!wrongClaim.ok) expect(wrongClaim.reason).toBe("signer-mismatch");
    expect((await sealedRecordView(store)).anchors).toEqual([]);
    await bindSigner(store, "Respondent", "Ethereum", ETH_FROM);
    const rightClaim = await recordAnchorVerified(store, { party: "Respondent", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, reader);
    expect(rightClaim.ok).toBe(true);
    expect((await sealedRecordView(store)).anchors).toContainEqual({ chain: "Ethereum", party: "Respondent", tx: txId, hash: sealed.hashHex });
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("signs through the party's own wallet clients: an injected Ethereum wallet and a wallet-standard Solana wallet", async () => {
    expect(base58Decode(SOLANA_MEMO_PROGRAM_ID)?.length).toBe(32);
    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const ethTx = buildEthereumAnchorTransaction({ hashHex, fromAddress: ETH_FROM });
    if (ethTx === undefined) throw new Error("anchor build failed");
    const sentEth: unknown[] = [];
    const injected = new BrowserInjectedWallet({
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts") return [ETH_FROM];
        if (method === "eth_sendTransaction") {
          sentEth.push(params);
          return `0x${"9a".repeat(32)}`;
        }
        return undefined;
      },
    });
    expect(await injected.send(ethTx)).toBe(`0x${"9a".repeat(32)}`);
    expect(sentEth).toEqual([[{ from: ETH_FROM, to: ETH_FROM, value: "0x0", data: `0x${hashHex}` }]]);

    const solPubkey = base58Encode(new Uint8Array(32).fill(5));
    const blockhash = base58Encode(new Uint8Array(32).fill(6));
    const serialized = buildSolanaMemoTransaction({ feePayerPubkey: solPubkey, dataText: hashHex, recentBlockhash: blockhash });
    expect(serialized).toBeDefined();
    expect(new TextDecoder().decode(serialized)).toContain(hashHex);
    const memoBytes = base58Decode(SOLANA_MEMO_PROGRAM_ID) ?? new Uint8Array(0);
    expect(Array.from(serialized ?? []).some((_, index) => memoBytes.every((byte, offset) => serialized?.[index + offset] === byte))).toBe(true);

    const signature = new Uint8Array(64).fill(11);
    const seenTransactions: Uint8Array[] = [];
    const wallet: WalletStandardWalletLike = {
      name: "FakeStandardWallet",
      features: {
        "standard:connect": {
          connect: async () => ({ accounts: [{ address: solPubkey }] }),
        },
        "solana:signAndSendTransaction": {
          signAndSendTransaction: async (inputs: readonly { readonly transaction: Uint8Array }[]) => {
            seenTransactions.push(inputs[0]?.transaction ?? new Uint8Array(0));
            return [signature];
          },
        },
      },
      accounts: [{ address: solPubkey }],
    };
    const solanaWallet = new WalletStandardSolanaWallet(wallet, "https://sol.example.test/rpc", async (_url, body) => ({
      ok: true,
      json: async () => {
        expect(JSON.parse(body).method).toBe("getLatestBlockhash");
        return { result: { value: { blockhash } } };
      },
    }));
    const ix = buildSolanaMemoInstruction(hashHex);
    if (ix === undefined) throw new Error("memo build failed");
    expect(await solanaWallet.send(ix)).toBe(base58Encode(signature));
    expect(solanaWallet.address).toBe(solPubkey);
    expect(seenTransactions).toHaveLength(1);
    expect(new TextDecoder().decode(seenTransactions[0])).toContain(hashHex);
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
  it("treats a transaction aged out of the node's lookup window as unshowable, never as a failed anchor that locks the seal", async () => {
    const nullReader = new HttpChainAnchorReader("https://eth.example.test/rpc", "https://sol.example.test/rpc", async () => ({
      ok: true,
      json: async () => ({ jsonrpc: "2.0", id: 1, result: null }),
    }));
    expect(await nullReader.ethereumStatus(`0x${"ab".repeat(32)}`)).toMatchObject({ finalized: false, unavailable: true });
    expect(await nullReader.solanaStatus(base58Encode(new Uint8Array(32).fill(4)))).toMatchObject({ finalized: false, unavailable: true });

    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const fakeReader = new LocalFakeChainAnchorReader();
    const ethTx = buildEthereumAnchorTransaction({ hashHex: sealed.hashHex, fromAddress: ETH_FROM });
    if (ethTx === undefined) throw new Error("anchor build failed");
    const txId = await new FakeEthereumWallet("injected", fakeReader).send(ethTx);
    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    expect((await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, fakeReader)).ok).toBe(true);
    await askToUnsealRecord(store, "Claimant");
    await askToUnsealRecord(store, "Respondent");
    const released = await unsealJointly(store, nullReader);
    expect(released.ok).toBe(true);
  });

  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"; spec/records.md, "Its hash is in the audit log"
  it("seals exactly once when two attempts race, and the winning payload survives for release", async () => {
    const { store } = newStore();
    const dispute = releasedByNotice(true);
    const attempt = (saltHex: string) =>
      sealRejectedProposal({ store, dispute, proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex });
    const [first, second] = await Promise.all([attempt(SALT), attempt("ffeeddccbbaa99887766554433221100")]);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect([first.already, second.already].filter(Boolean)).toHaveLength(1);
    expect(first.hashHex).toBe(second.hashHex);
    const payload = await store.sealedRecord<SealedRecordPayload>();
    expect(payload?.hashHex).toBe(first.hashHex);
    const verification = await verifySealForRelease(store, new RecordedChainAnchorReader({}));
    expect(verification.tokensVerified).toBe(true);
    expect((await sealedRecordView(store)).hashHex).toBe(first.hashHex);
  });

  // spec/records.md, "A sealed record exists only when the clause opted in and the proposal was not accepted"; spec/records.md, "Its hash is in the audit log"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
  it("seals exactly once through two separate store instances over one storage with slow authorities, and still releases", async () => {
    const backing = new Map<string, string>();
    const kv = {
      get: (key: string) => backing.get(key),
      put: (key: string, value: string) => {
        backing.set(key, value);
      },
      delete: (key: string) => {
        backing.delete(key);
      },
      list: ({ prefix }: { prefix: string }) => [...backing.entries()].filter(([key]) => key.startsWith(prefix)) as Iterable<[string, string]>,
    };
    expect(kvAdapter(kv)).toBe(kvAdapter(kv));
    const storeA = new EncryptedDocumentStore(kvAdapter(kv));
    const storeB = new EncryptedDocumentStore(kvAdapter(kv));
    expect(storeA.adapter).toBe(storeB.adapter);
    const slowFake = (name: string) => {
      const fake = new LocalFakeTimestampAuthority(name, () => GEN_TIME_MS);
      return {
        authority: name,
        devFake: true,
        requestTimestamp: async (hashHex: string) => {
          await new Promise((resolve) => setTimeout(resolve, 40));
          return fake.requestTimestamp(hashHex);
        },
        verify: (token: Parameters<typeof fake.verify>[0], hashHex: string) => fake.verify(token, hashHex),
      };
    };
    const dispute = releasedByNotice(true);
    const attempt = (store: EncryptedDocumentStore, saltHex: string) =>
      sealRejectedProposal({ store, dispute, proposalBytes: PROPOSAL_BYTES, day: 31, authorities: [slowFake("LocalFakeTSA1"), slowFake("LocalFakeTSA2")], saltHex });
    const [first, second] = await Promise.all([attempt(storeA, SALT), attempt(storeB, "ffeeddccbbaa99887766554433221100")]);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect([first.already, second.already].filter(Boolean)).toHaveLength(1);
    expect(first.hashHex).toBe(second.hashHex);
    const view = await sealedRecordView(storeB);
    expect(view.hashHex).toBe(first.hashHex);
    expect(view.log.filter((entry) => entry.tag === "SealAnchored")).toHaveLength(1);
    const payload = await storeB.sealedRecord<SealedRecordPayload>();
    expect(payload?.hashHex).toBe(first.hashHex);
    expect(await verifySealForRelease(storeA, new RecordedChainAnchorReader({}))).toMatchObject({ tokensVerified: true });
    const [askA, askB] = await Promise.all([askToUnsealRecord(storeA, "Claimant"), askToUnsealRecord(storeB, "Respondent")]);
    expect(askA.ok && askB.ok).toBe(true);
    const released = await unsealJointly(storeB, new RecordedChainAnchorReader({}));
    expect(released.ok).toBe(true);
    if (released.ok) expect(released.proposalBytes).toBe(PROPOSAL_BYTES);
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"
  it("verifies recorded-format tokens in every RFC 5652/5754 signer shape the configured authorities use, through the real client", async () => {
    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const hashBytes = Uint8Array.from(Buffer.from(hashHex, "hex"));
    const recordedAuthority = async (
      name: string,
      keyPair: CryptoKeyPair,
      shape: { readonly digestHash: "SHA-256" | "SHA-384" | "SHA-512"; readonly signatureAlgorithmOid: string },
    ) => {
      const spki = new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey));
      return new HttpTimestampAuthority(name, `https://tsa.example.test/${name}`, async (_url, init) => {
        const nonceHex = timestampRequestNonceHex(init.body) ?? "";
        const minted = await mintSignedTimestampToken({
          hashBytes,
          genTimeMs: GEN_TIME_MS,
          authorityName: name,
          privateKey: keyPair.privateKey,
          publicSpki: spki,
          nonceBytes: Uint8Array.from(Buffer.from(nonceHex, "hex")),
          digestHash: shape.digestHash,
          signatureAlgorithmOid: shape.signatureAlgorithmOid,
        });
        return { ok: true, status: 200, arrayBuffer: async () => minted.slice().buffer as ArrayBuffer };
      });
    };
    const rsaPair = async (hash: "SHA-256" | "SHA-384" | "SHA-512") =>
      (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash }, false, ["sign", "verify"])) as CryptoKeyPair;
    const ecPair = async (namedCurve: "P-256" | "P-384" | "P-521") =>
      (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve }, false, ["sign", "verify"])) as CryptoKeyPair;
    const shapes: readonly { readonly label: string; readonly authority: HttpTimestampAuthority }[] = [
      { label: "sha256WithRSAEncryption + SHA-256", authority: await recordedAuthority("Sectigo", await rsaPair("SHA-256"), { digestHash: "SHA-256", signatureAlgorithmOid: "1.2.840.113549.1.1.11" }) },
      { label: "rsaEncryption + SHA-384 digest", authority: await recordedAuthority("Sectigo", await rsaPair("SHA-384"), { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.113549.1.1.1" }) },
      { label: "sha384WithRSAEncryption + SHA-384", authority: await recordedAuthority("Sectigo", await rsaPair("SHA-384"), { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.113549.1.1.12" }) },
      { label: "sha512WithRSAEncryption + SHA-512", authority: await recordedAuthority("Sectigo", await rsaPair("SHA-512"), { digestHash: "SHA-512", signatureAlgorithmOid: "1.2.840.113549.1.1.13" }) },
      { label: "ECDSA P-256 ecdsa-with-SHA256", authority: await recordedAuthority("DigiCert", await ecPair("P-256"), { digestHash: "SHA-256", signatureAlgorithmOid: "1.2.840.10045.4.3.2" }) },
      { label: "ECDSA P-384 ecdsa-with-SHA384", authority: await recordedAuthority("DigiCert", await ecPair("P-384"), { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.10045.4.3.3" }) },
      { label: "ECDSA P-384 ecPublicKey + SHA-384", authority: await recordedAuthority("DigiCert", await ecPair("P-384"), { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.10045.2.1" }) },
      { label: "ECDSA P-521 ecdsa-with-SHA512", authority: await recordedAuthority("DigiCert", await ecPair("P-521"), { digestHash: "SHA-512", signatureAlgorithmOid: "1.2.840.10045.4.3.4" }) },
      { label: "sha256WithRSAEncryption signature with SHA-384 digestAlgorithm", authority: await recordedAuthority("Sectigo", await rsaPair("SHA-256"), { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.113549.1.1.11" }) },
    ];
    for (const { label, authority } of shapes) {
      const token = await authority.requestTimestamp(hashHex);
      expect(token, label).toBeDefined();
      if (token === undefined) continue;
      expect(await verifyTimestampToken(token, hashHex), label).toBe(true);
      expect(await verifyTimestampToken(token, "0".repeat(64)), label).toBe(false);
      const tampered = Buffer.from(token.tokenBase64, "base64");
      tampered[tampered.length - 10] = (tampered[tampered.length - 10] ?? 0) ^ 0xff;
      expect(await verifyTimestampToken({ ...token, tokenBase64: tampered.toString("base64") }, hashHex), label).toBe(false);
    }
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"; spec/records.md, "It is released only on a joint request or a tribunal's order after the merits"
  it("seals and releases through recorded-format authorities named DigiCert and Sectigo signing in RFC 5652/5754 shapes", async () => {
    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const hashBytes = Uint8Array.from(Buffer.from(hashHex, "hex"));
    const recorded = async (name: string, keyPair: CryptoKeyPair, shape: { readonly digestHash: "SHA-384"; readonly signatureAlgorithmOid: string }) => {
      const spki = new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey));
      return new HttpTimestampAuthority(name, `https://tsa.example.test/${name}`, async (_url, init) => {
        const nonceHex = timestampRequestNonceHex(init.body) ?? "";
        const minted = await mintSignedTimestampToken({
          hashBytes,
          genTimeMs: GEN_TIME_MS,
          authorityName: name,
          privateKey: keyPair.privateKey,
          publicSpki: spki,
          nonceBytes: Uint8Array.from(Buffer.from(nonceHex, "hex")),
          digestHash: shape.digestHash,
          signatureAlgorithmOid: shape.signatureAlgorithmOid,
        });
        return { ok: true, status: 200, arrayBuffer: async () => minted.slice().buffer as ArrayBuffer };
      });
    };
    const digicert = await recorded(
      "DigiCert",
      (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, false, ["sign", "verify"])) as CryptoKeyPair,
      { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.10045.4.3.3" },
    );
    const sectigo = await recorded(
      "Sectigo",
      (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-384" }, false, ["sign", "verify"])) as CryptoKeyPair,
      { digestHash: "SHA-384", signatureAlgorithmOid: "1.2.840.113549.1.1.12" },
    );
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: [digicert, sectigo], saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    expect(sealed.hashHex).toBe(hashHex);
    expect(sealed.state.tsaFirst).toBe("DigiCert");
    expect(sealed.state.tsaSecond).toBe("Sectigo");
    expect(await verifySealForRelease(store, new RecordedChainAnchorReader({}))).toMatchObject({ tokensVerified: true });
    await askToUnsealRecord(store, "Claimant");
    await askToUnsealRecord(store, "Respondent");
    const released = await unsealJointly(store, new RecordedChainAnchorReader({}));
    expect(released.ok).toBe(true);
    if (released.ok) expect(released.proposalBytes).toBe(PROPOSAL_BYTES);
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("binds one wallet per party per chain: first binding, correction before the first anchor and same-address rebind allowed; other-party naming and different binding after the first anchor refused", async () => {
    const { store } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const otherEth = "0x2222222222222222222222222222222222222222";
    let records = await store.recordsState();
    expect(canBindAnchorSigner(records, "Platform", "Claimant", "Ethereum", ETH_FROM)).toBe(true);
    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    records = await store.recordsState();
    expect(boundSigner(records, "Claimant", "Ethereum")).toBe(ETH_FROM);
    expect(canBindAnchorSigner(records, "Platform", "Claimant", "Ethereum", ETH_FROM)).toBe(true);
    await bindSigner(store, "Claimant", "Ethereum", otherEth);
    records = await store.recordsState();
    expect(boundSigner(records, "Claimant", "Ethereum")).toBe(otherEth);
    await bindSigner(store, "Claimant", "Ethereum", ETH_FROM);
    records = await store.recordsState();
    expect(canBindAnchorSigner(records, "Platform", "Respondent", "Ethereum", ETH_FROM)).toBe(false);
    const refusedOther = await store.applyRecordsEvent({ type: "bindAnchorSigner", party: "Respondent", chain: "Ethereum", signer: ETH_FROM }, "Platform");
    expect(boundSigner(refusedOther, "Respondent", "Ethereum")).toBe("");
    const solAddr = base58Encode(new Uint8Array(32).fill(5));
    await bindSigner(store, "Claimant", "Solana", solAddr);
    records = await store.recordsState();
    expect(canBindAnchorSigner(records, "Platform", "Respondent", "Solana", solAddr)).toBe(false);
    expect(canBindAnchorSigner(records, "Platform", "Respondent", "Ethereum", otherEth)).toBe(true);

    const fakeReader = new LocalFakeChainAnchorReader();
    const ethTx = buildEthereumAnchorTransaction({ hashHex: sealed.hashHex, fromAddress: ETH_FROM });
    if (ethTx === undefined) throw new Error("anchor build failed");
    const txId = await new FakeEthereumWallet("injected", fakeReader).send(ethTx);
    expect((await recordAnchorVerified(store, { party: "Claimant", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, fakeReader)).ok).toBe(true);
    records = await store.recordsState();
    expect(canBindAnchorSigner(records, "Platform", "Claimant", "Ethereum", otherEth)).toBe(false);
    const refusedLate = await store.applyRecordsEvent({ type: "bindAnchorSigner", party: "Claimant", chain: "Ethereum", signer: otherEth }, "Platform");
    expect(boundSigner(refusedLate, "Claimant", "Ethereum")).toBe(ETH_FROM);
    expect(canBindAnchorSigner(records, "Platform", "Claimant", "Ethereum", ETH_FROM)).toBe(true);

    const unboundClaim = await recordAnchorVerified(store, { party: "Respondent", chain: "Ethereum", txId, expectedSigner: ETH_FROM }, fakeReader);
    expect(unboundClaim.ok).toBe(false);
    if (!unboundClaim.ok) expect(unboundClaim.reason).toBe("signer-not-bound");
    expect((await sealedRecordView(store)).anchors.filter((anchor) => anchor.party === "Respondent")).toEqual([]);
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"
  it("verifies the stored recorded-format authority fixtures with their extra signed attributes and certificate chain", async () => {
    const sectigo = { authority: "Sectigo", tokenBase64: FIXTURE_SECTIGO_B64, genTimeMs: GEN_TIME_MS, imprintHashHex: FIXTURE_HASH_HEX, nonceHex: FIXTURE_SECTIGO_NONCE };
    const digicert = { authority: "DigiCert", tokenBase64: FIXTURE_DIGICERT_B64, genTimeMs: GEN_TIME_MS, imprintHashHex: FIXTURE_HASH_HEX, nonceHex: FIXTURE_DIGICERT_NONCE };
    expect(await verifyTimestampToken(sectigo, FIXTURE_HASH_HEX)).toBe(true);
    expect(await verifyTimestampToken(digicert, FIXTURE_HASH_HEX)).toBe(true);
    expect(await verifyTimestampToken(sectigo, "0".repeat(64))).toBe(false);
    expect(await verifyTimestampToken(digicert, "0".repeat(64))).toBe(false);
    expect(await verifyTimestampToken({ ...sectigo, nonceHex: FIXTURE_DIGICERT_NONCE }, FIXTURE_HASH_HEX)).toBe(false);
    const tampered = Buffer.from(FIXTURE_DIGICERT_B64, "base64");
    tampered[tampered.length - 12] = (tampered[tampered.length - 12] ?? 0) ^ 0xff;
    expect(await verifyTimestampToken({ ...digicert, tokenBase64: tampered.toString("base64") }, FIXTURE_HASH_HEX)).toBe(false);
  });

  // spec/records.md, "The seal is timestamped by two independent authorities"
  it("verifies an ECDSA token whose chain carries a smaller-curve authority-named certificate first", async () => {
    const hashHex = await saltedHashHex(PROPOSAL_BYTES, SALT);
    const hashBytes = Uint8Array.from(Buffer.from(hashHex, "hex"));
    const signer = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const chain = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", signer.publicKey));
    const chainSpki = new Uint8Array(await crypto.subtle.exportKey("spki", chain.publicKey));
    const authority = new HttpTimestampAuthority("DigiCert", "https://tsa.example.test/DigiCert", async (_url, init) => {
      const nonceHex = timestampRequestNonceHex(init.body) ?? "";
      const minted = await mintSignedTimestampToken({
        hashBytes,
        genTimeMs: GEN_TIME_MS,
        authorityName: "DigiCert",
        privateKey: signer.privateKey,
        publicSpki: spki,
        nonceBytes: Uint8Array.from(Buffer.from(nonceHex, "hex")),
        digestHash: "SHA-384",
        signatureAlgorithmOid: "1.2.840.10045.4.3.3",
        realFormatExtras: true,
        chainPublicSpki: chainSpki,
        chainAuthorityName: "DigiCert TimeStamping CA",
      });
      return { ok: true, status: 200, arrayBuffer: async () => minted.slice().buffer as ArrayBuffer };
    });
    const token = await authority.requestTimestamp(hashHex);
    expect(token).toBeDefined();
    if (token !== undefined) expect(await verifyTimestampToken(token, hashHex)).toBe(true);
  });

  // spec/records.md, "An on-chain anchor is recorded only for the seal's own hash, once finalized"
  it("folds wallet bindings stored under the old storage keys into the records bindings, so an old binding still bars the other party", async () => {
    const { store, adapter } = newStore();
    const sealed = await sealRejectedProposal({ store, dispute: releasedByNotice(true), proposalBytes: PROPOSAL_BYTES, day: 31, authorities: fakeAuthorities(), saltHex: SALT });
    expect(sealed.ok).toBe(true);
    const legacyAddress = "0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa";
    const records = await store.recordsState();
    await adapter.put("records", JSON.stringify({ ...records, anchorSigners: undefined }));
    await adapter.put("anchorSigner:Claimant:Ethereum", legacyAddress);
    const migrated = await store.recordsState();
    expect(boundSigner(migrated, "Claimant", "Ethereum")).toBe(legacyAddress.toLowerCase());
    expect(canBindAnchorSigner(migrated, "Platform", "Respondent", "Ethereum", legacyAddress.toLowerCase())).toBe(false);
    expect(canBindAnchorSigner(migrated, "Platform", "Claimant", "Ethereum", legacyAddress.toLowerCase())).toBe(true);
  });
});
