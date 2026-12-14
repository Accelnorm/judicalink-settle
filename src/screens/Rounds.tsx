import type { ScreenContext } from "../appContext.ts";
import { isClosed } from "../../gen/dispute.ts";
import { loadReleaseNotices } from "../api.ts";
import { Button, Section, Field, panel, controlClass } from "../components.tsx";

export function RoundsScreen({ context }: { readonly context: ScreenContext }) {
  const { id, dispute, busy, signedIn, confirmingFailure, setConfirmingFailure, extensionUntil, setExtensionUntil, roundsMessage, releaseNotices, setReleaseNotices, sealedView, sealedMessage, anchorBuildText, anchorChain, ethereumWalletAddress, setEthereumWalletAddress, solanaWalletAddress, setSolanaWalletAddress, anchorTxId, setAnchorTxId, releasedProposalBytes, isFiledReal, myRole, run, doRespondToProposal, doAskExtension, doGiveFailureNotice, doLoadSealedRecord, doBuildAnchor, doInjectedEthereumAnchor, doWalletStandardSolanaAnchor, doFakeWalletAnchor, doRecordAnchorTx, doAskToUnseal } = context;
  if (dispute === undefined) return null;
  return (
    <>
          {!dispute.demo && isFiledReal && myRole !== undefined && signedIn?.emailVerified === true && (
            <Section label="Rounds, deadline and release" className={panel} title="Rounds, deadline and release">
              <p data-testid="rounds-status">
                Round {dispute.round} of at most 3
                {dispute.deadline >= 0 ? `; the deadline is day ${dispute.deadline} (30 days from the first delivered proposal, unless both parties agreed an extension)` : "; no deadline is running yet, because no proposal has been delivered"}.
                Unless every party signs the same version by the deadline, the dispute is released and each party is free to go to arbitration or court.
              </p>
              {dispute.extensionAsks.length > 0 && (
                <p data-testid="extension-asks">
                  Extension asks recorded from: {dispute.extensionAsks.join(", ")} for day {dispute.extensionTo}. It takes both parties asking for the same day; neither party can extend it alone.
                </p>
              )}
              {!isClosed(dispute.phase) && dispute.phase !== "Draft" && (
                <div className="flex flex-wrap items-end gap-2">
                  {dispute.phase === "Delivered" && dispute.round < 3 && !(myRole === "respondent" && dispute.respondentAbsent) && (
                    <Button type="button" data-testid="rounds-respond" disabled={busy} onClick={() => void doRespondToProposal()}>
                      Respond with new evidence or arguments
                    </Button>
                  )}
                  {dispute.deadline >= 0 && !dispute.respondentAbsent && (
                    <>
                      <label className="flex flex-col gap-1">
                        Extend the deadline to day
                        <input
                          data-testid="extension-until"
                          type="number"
                          min="0"
                          className={controlClass}
                          value={extensionUntil}
                          onChange={(e) => setExtensionUntil(e.target.value)}
                        />
                      </label>
                      <Button type="button" data-testid="rounds-extension" disabled={busy} onClick={() => void doAskExtension()}>
                        Ask to extend the deadline (needs both parties)
                      </Button>
                    </>
                  )}
                  {!(myRole === "respondent" && dispute.respondentAbsent) && (
                    <Button variant="danger"
                      type="button"
                      data-testid="release-failure-notice"
                    disabled={busy}
                    onClick={() => {
                      if (confirmingFailure) void doGiveFailureNotice();
                      else setConfirmingFailure(true);
                    }}
                  >
                      {confirmingFailure ? "Confirm: give notice that the step has failed and release the dispute" : "Give written notice that the step has failed"}
                    </Button>
                  )}
                  {confirmingFailure && !(myRole === "respondent" && dispute.respondentAbsent) && <p role="status">This releases the dispute at once and cannot be undone: choose the button again only if you mean it.</p>}
                </div>
              )}
              {roundsMessage !== undefined && <p role="status" data-testid="rounds-result">{roundsMessage}</p>}
              {dispute.phase === "Released" && (
                <div className="flex flex-col gap-2">
                  <p data-testid="released-status">
                    This dispute was released on day {dispute.closedOn}. The step required by the clause has been completed, and each party is free to go to arbitration or court. The proposal is
                    confidential and inadmissible by default.
                  </p>
                  {releaseNotices.length > 0 ? (
                    releaseNotices.map((notice) => (
                      <article key={notice.id} data-testid="release-notice" className="flex flex-col gap-1">
                        <h3 className="font-semibold">{notice.subject}</h3>
                        <p>Issued to you ({notice.party}) at {notice.recipient}.</p>
                        <p style={{ whiteSpace: "pre-wrap" }}>{notice.body}</p>
                      </article>
                    ))
                  ) : (
                    <Button className="self-start" type="button" disabled={busy} onClick={() => void run(async () => { if (id !== undefined) setReleaseNotices(await loadReleaseNotices(id)); })}>
                      Show my release notice
                    </Button>
                  )}
                  {dispute.terms.costPenalty && (
                    <div className="flex flex-col gap-2" data-testid="sealed-record">
                      <h3 className="font-semibold">Sealed record of the rejected proposal</h3>
                      <p>
                        This clause opted into the cost penalty, so the final proposal stands sealed for a later tribunal: its salted hash (SHA-256 of the proposal
                        with a random salt kept beside the seal) is in the audit log, timestamped by two independent authorities. Only that hash ever left the
                        platform. The sealed proposal itself is shown to nobody until it is released on both parties&apos; joint request, or on a tribunal&apos;s
                        order after the merits are decided.
                      </p>
                      {sealedView === undefined ? (
                        <Button className="self-start" type="button" data-testid="load-sealed-record" disabled={busy} onClick={() => void doLoadSealedRecord()}>
                          Show the sealed record
                        </Button>
                      ) : !sealedView.exists ? (
                        <p data-testid="sealed-record-none">No sealed record stands for this dispute.</p>
                      ) : sealedView.released ? (
                        <div className="flex flex-col gap-1">
                          <p data-testid="sealed-record-released">
                            The sealed record was released ({sealedView.releaseReason === "TribunalOrder" ? "tribunal's order after the merits" : "both parties' joint request"}).
                          </p>
                          {(releasedProposalBytes ?? sealedView.proposalBytes) !== undefined && (
                            <pre style={{ whiteSpace: "pre-wrap" }} className="break-all" data-testid="released-proposal">{releasedProposalBytes ?? sealedView.proposalBytes}</pre>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          <p data-testid="sealed-record-hash" className="break-all">
                            Salted seal hash: {sealedView.hashHex}. Timestamped by {sealedView.tsaAuthorities.join(" and ")}
                            {sealedView.devFakeTsa ? " (local dev fake authorities in this build; the real public timestamping authorities are an owner setup step)" : ""}.
                          </p>
                          {sealedView.anchors.length > 0 ? (
                            <ul className="list-disc pl-6" data-testid="sealed-anchors">
                              {sealedView.anchors.map((anchor) => (
                                <li key={`${anchor.chain}:${anchor.tx}`}>{anchor.chain} anchor by {anchor.party}: <code className="break-all">{anchor.tx}</code> (finalized, carrying exactly the seal hash)</li>
                              ))}
                            </ul>
                          ) : (
                            <p>No on-chain anchor is recorded. Anchoring is optional and never blocks the seal or its release.</p>
                          )}
                          <Field htmlFor="ethereum-wallet-address" label="Your own Ethereum wallet address (for the self-send anchor; use a fresh wallet)"><input
                              id="ethereum-wallet-address"
                              data-testid="ethereum-wallet-address"
                              type="text"
                              className={controlClass}
                              value={ethereumWalletAddress}
                              onChange={(e) => setEthereumWalletAddress(e.target.value)}
                            />
                          </Field>
                          <Field htmlFor="solana-wallet-address" label="Your own Solana wallet address (for the Memo anchor; use a fresh wallet)"><input
                              id="solana-wallet-address"
                              data-testid="solana-wallet-address"
                              type="text"
                              className={controlClass}
                              value={solanaWalletAddress}
                              onChange={(e) => setSolanaWalletAddress(e.target.value)}
                            />
                          </Field>
                          <div className="flex flex-row flex-wrap gap-2">
                            <Button type="button" data-testid="anchor-ethereum" disabled={busy} onClick={() => void doBuildAnchor("Ethereum")}>
                              Anchor on Ethereum
                            </Button>
                            <Button type="button" data-testid="anchor-solana" disabled={busy} onClick={() => void doBuildAnchor("Solana")}>
                              Anchor on Solana
                            </Button>
                            <Button type="button" data-testid="wallet-ethereum" disabled={busy} onClick={() => void doInjectedEthereumAnchor()}>
                              Connect injected wallet and anchor on Ethereum
                            </Button>
                            <Button type="button" data-testid="wallet-solana" disabled={busy} onClick={() => void doWalletStandardSolanaAnchor()}>
                              Connect Solana wallet and anchor on Solana
                            </Button>
                          </div>
                          <p>
                            The platform builds the transaction (Ethereum: a zero-value self-send whose data is the hash; Solana: a Memo instruction) and you sign
                            and pay in your own wallet — Ethereum by an injected wallet or WalletConnect, Solana by a wallet-standard wallet or Mobile Wallet
                            Adapter. The platform holds no wallet and pays no fees. The transaction carries the salted hash only: no platform name and no
                            dispute id. Use a fresh wallet, because the transaction publicly ties that address to a timestamp.
                          </p>
                          <div className="flex flex-row flex-wrap gap-2">
                            <Button type="button" data-testid="fake-wallet-ethereum" disabled={busy} onClick={() => void doFakeWalletAnchor("Ethereum")}>
                              Dev only: fake-wallet Ethereum anchor
                            </Button>
                            <Button type="button" data-testid="fake-wallet-solana" disabled={busy} onClick={() => void doFakeWalletAnchor("Solana")}>
                              Dev only: fake-wallet Solana anchor
                            </Button>
                          </div>
                          {anchorBuildText !== undefined && <pre style={{ whiteSpace: "pre-wrap" }} className="break-all" data-testid="anchor-build">{anchorBuildText}</pre>}
                          <label htmlFor="anchor-tx-id">
                            Transaction id from your own wallet ({anchorChain})
                            <input
                              id="anchor-tx-id"
                              data-testid="anchor-tx-id"
                              type="text"
                              className={`ml-2 ${controlClass}`}
                              value={anchorTxId}
                              onChange={(e) => setAnchorTxId(e.target.value)}
                            />
                          </label>
                          <Button className="self-start" type="button" data-testid="record-anchor" disabled={busy} onClick={() => void doRecordAnchorTx()}>
                            Record this anchor transaction
                          </Button>
                          <Button className="self-start" type="button" data-testid="ask-unseal" disabled={busy} onClick={() => void doAskToUnseal()}>
                            Ask to release the sealed record
                          </Button>
                          <p>Release asks standing: {sealedView.unsealAsks.join(", ") || "none yet"}. A tribunal&apos;s order releases it instead, only after the merits are decided.</p>
                        </div>
                      )}
                      {sealedMessage !== undefined && <p role="status" data-testid="sealed-result">{sealedMessage}</p>}
                    </div>
                  )}
                </div>
              )}
            </Section>
          )}
    </>
  );
}
