import { layout, escapeHtml } from './layout.js';

export function linkerPage({ user } = {}) {
  const body = `
    <section class="linker-hero">
      <span class="hero-eyebrow"><span class="dot"></span> Isolated pairing sandbox</span>
      <h1>Link a WhatsApp number</h1>
      <p>
        Pairing runs in a temporary socket that is destroyed before the production worker connects. Scan a QR code or
        use an 8-digit code, then claim the session key in your dashboard.
      </p>
    </section>

    <div class="linker-shell">
      <div class="card" id="pairPanel">
        <div class="split" style="margin-bottom:16px">
          <div>
            <span class="section-kicker" style="margin-bottom:5px">Step 1 · Pair the device</span>
            <h2>Connect the WhatsApp account</h2>
            <p class="card-sub" style="margin:0">Choose a pairing mode and keep this page open until the link completes.</p>
          </div>
          <span id="statusBadge" class="badge badge-muted"><span class="dot"></span>Idle</span>
        </div>

        <div class="mode-switch" role="tablist" aria-label="Pairing mode">
          <button type="button" class="btn" id="modeQr" role="tab" aria-selected="true">QR code scan</button>
          <button type="button" class="btn btn-ghost" id="modeCode" role="tab" aria-selected="false">8-digit pairing code</button>
        </div>

        <div id="qrPanel">
          <div style="display:grid;place-items:center;gap:12px;padding:4px 0">
            <div class="qr-frame">
              <img id="qrImg" alt="WhatsApp pairing QR code" style="display:none" />
              <div id="qrPlaceholder" class="qr-placeholder">Press <strong>Start QR pairing</strong> to generate a live code.<br />The code refreshes automatically while pairing is open.</div>
            </div>
            <div class="btn-row" style="justify-content:center">
              <button type="button" class="btn" id="startQr">Start QR pairing</button>
            </div>
          </div>
        </div>

        <div id="codePanel" style="display:none">
          <div class="field">
            <label for="phone">WhatsApp number</label>
            <input class="input" id="phone" placeholder="+254 740 841168" autocomplete="tel" />
            <div class="hint">Include the country code. Kenyan 07…, 01… and +254… formats are accepted.</div>
          </div>
          <div class="btn-row"><button type="button" class="btn" id="startCode">Generate pairing code</button></div>
          <div style="margin-top:18px;display:none" id="codeBox">
            <span class="kpi-label">Your 8-digit pairing code</span>
            <div class="code-display" id="codeValue">••••••••</div>
            <div class="hint" style="text-align:center;margin-top:10px">Enter this code in WhatsApp › Linked devices › Link with phone number.</div>
          </div>
        </div>

        <div id="startError" class="error" style="margin-top:12px"></div>

        <div class="btn-row" style="margin-top:18px">
          <button type="button" class="btn btn-ghost btn-sm" id="cancelPairing" style="display:none">Cancel pairing</button>
          <a class="btn btn-ghost btn-sm" href="/dashboard/session">Go to Session Manager</a>
        </div>

        <div class="mini-card" style="margin-top:16px">
          <div class="split" style="align-items:flex-start">
            <div><span class="kpi-label">Requirements</span><p class="card-sub" style="margin:6px 0 0">A phone with WhatsApp installed and an active internet connection.</p></div>
            <span class="badge badge-info"><span class="dot"></span>Isolated</span>
          </div>
        </div>
      </div>

      <div class="card card-tint">
        <span class="section-kicker" style="margin-bottom:5px">Step by step</span>
        <h2>How pairing works</h2>
        <div class="steps" style="margin-top:14px">
          <div class="step"><span class="step-no">1</span><div><strong>Choose a mode</strong><p>Scan a QR code, or receive an 8-digit code for the phone.</p></div></div>
          <div class="step"><span class="step-no">2</span><div><strong>Open WhatsApp on the phone</strong><p>Go to Settings › Linked devices › Link a device.</p></div></div>
          <div class="step"><span class="step-no">3</span><div><strong>Scan or enter the code</strong><p>Confirm the link on the phone. Keep the browser open.</p></div></div>
          <div class="step"><span class="step-no">4</span><div><strong>Receive two messages</strong><p>A confirmation banner and a protected security message arrive in your own WhatsApp chat.</p></div></div>
          <div class="step"><span class="step-no">5</span><div><strong>Claim the session</strong><p>Tap Copy Session Key in the security message, then paste it into the dashboard Session Manager.</p></div></div>
        </div>
        <div class="alert alert-warn" style="margin-top:16px;margin-bottom:0">Never share the session key. It is a credential for this WhatsApp device. The pairing socket is closed immediately after linking, and the production worker connects only after you claim the key.</div>
        <div class="rowline" style="margin-top:14px"><span>Session format</span><span class="mono">whizpoint!&lt;id&gt;</span></div>
        <div class="rowline"><span>Claimed once</span><span>Per session key</span></div>
        <div class="rowline"><span>Recovery</span><span>Pair again after a logout</span></div>
      </div>
    </div>

    <div class="card linker-success" id="successPanel" style="display:none;margin-top:18px">
      <div class="split">
        <div>
          <span class="section-kicker" style="margin-bottom:5px;color:var(--ok)">Pairing complete</span>
          <h2>WhatsApp linked successfully</h2>
          <p class="card-sub" style="margin:0">Session created and ready to claim in your workspace.</p>
        </div>
        <span class="badge badge-ok"><span class="dot"></span>Linked</span>
      </div>
      <div class="grid grid-2" style="margin-top:16px">
        <div>
          <div class="rowline"><span>Connected number</span><span class="mono" id="successPhone"></span></div>
          <div class="rowline"><span>Linked at</span><span id="successTime"></span></div>
          <div class="rowline"><span>Engine status</span><span>Ready for dashboard claim</span></div>
          <div class="rowline"><span>Next step</span><span>Open Session Manager and paste the key</span></div>
        </div>
        <div>
          <span class="kpi-label">Session key</span>
          <div class="code code-light" id="successKey" style="margin-top:8px;white-space:pre-wrap;word-break:break-all">whizpoint!…</div>
          <div class="btn-row" style="margin-top:10px">
            <button type="button" class="btn btn-sm" id="copyKey" data-copy="" data-label="Copy session key">Copy session key</button>
            <a class="btn btn-ghost btn-sm" href="/dashboard/session">Open Session Manager</a>
          </div>
          <div class="hint">This key is also delivered in WhatsApp through a protected copy button. Never forward it.</div>
        </div>
      </div>
      <div class="alert alert-warn" style="margin-top:16px;margin-bottom:0">The key is shown only while this pairing attempt is open. If you close this page before claiming, you can still use the copy button in the WhatsApp security message.</div>
    </div>

    <script>
      (function () {
        var state = { attemptId: null, mode: 'qr', timer: null };
        function q(id) { return document.getElementById(id); }
        function setStatus(text, tone) {
          var badge = q('statusBadge');
          badge.className = 'badge badge-' + tone;
          badge.innerHTML = '<span class="dot"></span>' + text;
        }
        function show(id, visible) { q(id).style.display = visible ? '' : 'none'; }
        function stopPoll() { if (state.timer) { clearTimeout(state.timer); state.timer = null; } }
        function setMode(mode) {
          state.mode = mode;
          q('modeQr').className = mode === 'qr' ? 'btn' : 'btn btn-ghost';
          q('modeCode').className = mode === 'code' ? 'btn' : 'btn btn-ghost';
          q('modeQr').setAttribute('aria-selected', mode === 'qr' ? 'true' : 'false');
          q('modeCode').setAttribute('aria-selected', mode === 'code' ? 'true' : 'false');
          show('qrPanel', mode === 'qr');
          show('codePanel', mode === 'code');
          q('startError').textContent = '';
          stopPoll();
          state.attemptId = null;
          setStatus('Idle', 'muted');
          show('successPanel', false);
          show('pairPanel', true);
        }
        function startError(message) {
          setStatus('Error', 'bad');
          q('startError').textContent = message;
        }
        async function start() {
          stopPoll();
          show('successPanel', false);
          q('startError').textContent = '';
          var payload = { mode: state.mode };
          if (state.mode === 'code') {
            var phone = q('phone').value.trim();
            if (!phone) { startError('Enter the WhatsApp number with country code.'); return; }
            payload.phone = phone;
          }
          setStatus('Starting…', 'warn');
          show('cancelPairing', true);
          try {
            var res = await fetch('/linker/api/start', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            var data = await res.json();
            if (!res.ok) { startError(data.error || 'Could not start pairing.'); show('cancelPairing', false); return; }
            state.attemptId = data.attempt_id;
            if (data.qr) { q('qrImg').src = data.qr; show('qrImg', true); show('qrPlaceholder', false); }
            if (data.code) { q('codeValue').textContent = data.code; show('codeBox', true); }
            poll();
          } catch (error) {
            startError('Network error. Check your connection and try again.');
          }
        }
        async function poll() {
          if (!state.attemptId) return;
          try {
            var res = await fetch('/linker/api/attempt/' + encodeURIComponent(state.attemptId));
            var data = await res.json();
            if (!res.ok) { startError(data.error || 'Pairing attempt not found.'); show('cancelPairing', false); return; }
            if (data.status === 'qr') {
              if (data.qr) { q('qrImg').src = data.qr; show('qrImg', true); show('qrPlaceholder', false); }
              setStatus('Awaiting scan', 'warn');
            } else if (data.status === 'code') {
              if (data.code) { q('codeValue').textContent = data.code; show('codeBox', true); }
              setStatus('Awaiting code entry', 'warn');
            } else if (data.status === 'linking' || data.status === 'starting') {
              setStatus('Connecting…', 'warn');
            } else if (data.status === 'linked') {
              setStatus('Linked', 'ok');
              state.attemptId = null;
              show('successPanel', true);
              show('pairPanel', false);
              q('successPhone').textContent = data.phone || '';
              q('successTime').textContent = data.linked_at ? new Date(data.linked_at).toLocaleString() : '';
              q('successKey').textContent = data.session_key || '';
              q('copyKey').setAttribute('data-copy', data.session_key || '');
              return;
            } else if (data.status === 'expired' || data.status === 'error' || data.status === 'cancelled') {
              startError(data.error || 'Pairing attempt ended. Start again.');
              show('cancelPairing', false);
              return;
            }
            state.timer = setTimeout(poll, 2000);
          } catch (error) {
            state.timer = setTimeout(poll, 3000);
          }
        }
        async function cancel() {
          if (!state.attemptId) return;
          stopPoll();
          try {
            await fetch('/linker/api/cancel/' + encodeURIComponent(state.attemptId), { method: 'POST' });
          } catch (error) { /* best effort */ }
          state.attemptId = null;
          setStatus('Cancelled', 'muted');
          show('cancelPairing', false);
          show('codeBox', false);
          show('qrImg', false);
          show('qrPlaceholder', true);
        }
        q('modeQr').addEventListener('click', function () { setMode('qr'); });
        q('modeCode').addEventListener('click', function () { setMode('code'); });
        q('startQr').addEventListener('click', start);
        q('startCode').addEventListener('click', start);
        q('cancelPairing').addEventListener('click', cancel);
      })();
    </script>
  `;

  return layout({
    title: 'Session Linker',
    user,
    active: 'linker',
    publicPage: true,
    body,
  });
}
