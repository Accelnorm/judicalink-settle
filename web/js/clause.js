// Presentation-only preview for the clause builder: choosing an option
// re-renders the sample text. Nothing is saved or sent anywhere.
const state = { variant: 'msa', mode: 'b', penalty: 'off', fees: 'equal', review: 'default' };

function paragraphs(s) {
  const doc = s.variant === 'ts' ? 'this term sheet and any agreement entered into under it' : 'this Agreement';
  const p = [
    '(a) Any dispute arising out of or relating to ' + doc + ' shall first be submitted to Judicalink Settle, the AI settlement process administered by Judicalink under the Judicalink Platform Rules in force on the date the dispute is filed. Completing that process is a condition precedent to any arbitration or court proceeding.',
    s.mode === 'b'
      ? '(b) A settlement proposal binds the parties only when every party signs the same version. The process ends when every party has signed, when 30 days have passed since filing (unless the parties agree in writing to extend), or when either party gives written notice under the Platform Rules that the process has failed.'
      : '(b) The dispute shall be finally decided by a binding award under the Platform Rules for arbitration on the documents. A human arbitrator from the Platform roster shall decide the dispute personally and issue the award as their own. The seat of arbitration is New York, New York.',
    s.review === 'required'
      ? '(c) Every proposal shall be reviewed by a licensed human neutral before it is delivered to the parties.'
      : '(c) Proposals shall be reviewed by a licensed human neutral as the Platform Rules provide, unless both parties agree otherwise in writing.',
    s.fees === 'equal' ? '(d) The parties shall pay the Platform fees in equal shares.' : '(d) The party that files the dispute shall pay the Platform fees.'
  ];
  if (s.penalty === 'on') p.push('(e) A party that rejects the final proposal and later obtains a result no more favourable shall bear the costs the other party incurs after the rejection, as set out in the Platform Rules.');
  p.push((s.penalty === 'on' ? '(f)' : '(e)') + ' Nothing in this clause prevents either party from seeking urgent interim relief from a court of competent jurisdiction.');
  return p;
}

function render() {
  const box = document.getElementById('clause-paras');
  box.replaceChildren(...paragraphs(state).map(t => Object.assign(document.createElement('p'), { textContent: t })));
  document.querySelectorAll('.opt').forEach(b => b.setAttribute('aria-pressed', String(state[b.dataset.key] === b.dataset.val)));
}

document.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => { state[b.dataset.key] = b.dataset.val; render(); }));
render();
