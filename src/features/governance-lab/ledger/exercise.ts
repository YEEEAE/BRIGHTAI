import { appendLedgerEntry, hashLedgerEvent, verifyLedgerChain } from '../../../engines/governance/index.mjs';
import { presets } from './presets';
import type { SyntheticEntry } from './types';

export function mountExercise(root: HTMLElement) {

  let currentPreset: keyof typeof presets = 'shipping';
  let originalChain: SyntheticEntry[] = [];
  let selectedReceiptIdx = 0;
  let isolatedCopy: SyntheticEntry[] = [];
  let selectedCopyIdx = 0;

  // DOM elements
  const tabs = root.querySelectorAll<HTMLButtonElement>('.tab-btn');
  const panels = root.querySelectorAll<HTMLButtonElement>('.exercise-panel');
  const tabCreateCount = root.querySelector<HTMLElement>('#tab-create-count')!;

  const evType = root.querySelector<HTMLSelectElement>('#ev-type')!;
  const evActor = root.querySelector<HTMLInputElement>('#ev-actor')!;
  const evDetail = root.querySelector<HTMLTextAreaElement>('#ev-detail')!;
  const btnCreateEvent = root.querySelector<HTMLButtonElement>('#btn-create-event')!;
  const btnResetLab = root.querySelector<HTMLElement>('#btn-reset-lab')!;
  const createStepHeading = root.querySelector<HTMLElement>('#create-step-heading')!;
  const receiptsStatusLabel = root.querySelector<HTMLElement>('#receipts-status-label')!;
  const receiptsEmpty = root.querySelector<HTMLElement>('#receipts-empty')!;
  const receiptsContainer = root.querySelector<HTMLElement>('#receipts-container')!;
  const receiptList = root.querySelector<HTMLElement>('#receipt-list')!;
  const receiptTable = root.querySelector<HTMLElement>('#receipt-table')!;
  const presetChips = root.querySelectorAll<HTMLButtonElement>('[data-preset]');

  const verifyPrereqNote = root.querySelector<HTMLElement>('#verify-prereq-note')!;
  const verifyReadyBox = root.querySelector<HTMLElement>('#verify-ready-box')!;
  const btnRunVerify = root.querySelector<HTMLElement>('#btn-run-verify')!;
  const btnGoTamper = root.querySelector<HTMLElement>('#btn-go-tamper')!;
  const verifyStatusLabel = root.querySelector<HTMLElement>('#verify-status-label')!;
  const verifyEmpty = root.querySelector<HTMLElement>('#verify-empty')!;
  const verifyResult = root.querySelector<HTMLElement>('#verify-result')!;

  const tamperPrereqNote = root.querySelector<HTMLElement>('#tamper-prereq-note')!;
  const tamperEditorBox = root.querySelector<HTMLElement>('#tamper-editor-box')!;
  const copySelectorBtns = root.querySelectorAll<HTMLButtonElement>('[data-copy-index]');
  const copyActor = root.querySelector<HTMLInputElement>('#copy-actor')!;
  const copyDetail = root.querySelector<HTMLTextAreaElement>('#copy-detail')!;
  const btnCheckDiff = root.querySelector<HTMLElement>('#btn-check-diff')!;
  const btnRestoreCopy = root.querySelector<HTMLElement>('#btn-restore-copy')!;
  const tamperStatusLabel = root.querySelector<HTMLElement>('#tamper-status-label')!;
  const tamperEmpty = root.querySelector<HTMLElement>('#tamper-empty')!;
  const tamperResult = root.querySelector<HTMLElement>('#tamper-result')!;

  function escapeHtml(str: string) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shortHash(hash: string | null) {
    if (!hash) return '';
    return hash.slice(0, 12) + '…' + hash.slice(-10);
  }

  function switchTab(target?: string) {
    tabs.forEach(tab => {
      const active = tab.dataset.target === target;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    panels.forEach((p) => p.classList.toggle('active', p.id === 'panel-' + target));
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.target));
    tab.addEventListener('keydown', event => {
      const offset = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
      const index = Array.from(tabs).indexOf(tab);
      const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[tabs.length - 1]
        : offset === undefined ? null : tabs[(index + offset + tabs.length) % tabs.length];
      if (!next) return;
      event.preventDefault();
      switchTab(next.dataset.target);
      next.focus();
    });
  });

  function loadFormForStep(stepIndex: number) {
    const list = presets[currentPreset];
    const sample = list[Math.min(stepIndex, list.length - 1)];
    evType.value = sample.type;
    evActor.value = sample.actor;
    evDetail.value = sample.detail;
  }

  function syncStageAvailability() {
    const count = originalChain.length;
    if (count === 0) renderReceipts();
    tabCreateCount.textContent = count + '/2';

    if (count === 0) {
      createStepHeading.textContent = 'إدخال الحدث الاصطناعي (1 من 2)';
      btnCreateEvent.innerHTML = '<span>تسجيل الحدث 1 وتوليد البصمة</span>';
      receiptsStatusLabel.textContent = 'بانتظار تسجيل الحدث الأول';
      receiptsEmpty.hidden = false;
      receiptsContainer.hidden = true;
      evType.disabled = evActor.disabled = evDetail.disabled = false;
    } else if (count === 1) {
      createStepHeading.textContent = 'إدخال الحدث الاصطناعي (2 من 2)';
      btnCreateEvent.innerHTML = '<span>تسجيل الحدث 2 وربطه بالسابق</span>';
      receiptsStatusLabel.textContent = 'تم تسجيل 1 من 2';
      receiptsEmpty.hidden = true;
      receiptsContainer.hidden = false;
      evType.disabled = evActor.disabled = evDetail.disabled = false;
    } else {
      createStepHeading.textContent = 'اكتملت السلسلة المحلية (2 من 2)';
      btnCreateEvent.innerHTML = '<span>الانتقال إلى التحقق من السلسلة</span>';
      receiptsStatusLabel.textContent = 'سلسلة مكتملة (حدثان مرتبطان)';
      receiptsEmpty.hidden = true;
      receiptsContainer.hidden = false;
      evType.disabled = true;
      evActor.disabled = true;
      evDetail.disabled = true;
    }

    const ready = count === 2;
    verifyPrereqNote.hidden = ready;
    verifyReadyBox.hidden = !ready;
    tamperPrereqNote.hidden = ready;
    tamperEditorBox.hidden = !ready;

    if (!ready) {
      verifyEmpty.hidden = false;
      verifyResult.hidden = true;
      verifyResult.replaceChildren();
      verifyStatusLabel.textContent = 'لم يُنفّذ التحقق بعد';
      tamperEmpty.hidden = false;
      tamperResult.hidden = true;
      tamperResult.replaceChildren();
      tamperStatusLabel.textContent = 'لم يُفحص الفرق بعد';
    }
  }

  function renderReceipts() {
    receiptList.replaceChildren();
    receiptTable.replaceChildren();
    originalChain.forEach((ev, idx) => {
      if (idx > 0) {
        const conn = document.createElement('div');
        conn.className = 'chain-connector';
        conn.innerHTML =
          '<span>مرتبط ببصمة <span class="en">' +
          originalChain[idx - 1].id +
          '</span> (<span class="en">' +
          shortHash(ev.previous_hash) +
          '</span>)</span>';
        receiptList.appendChild(conn);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'receipt-row' + (idx === selectedReceiptIdx ? ' active' : '');
      btn.setAttribute('aria-pressed', String(idx === selectedReceiptIdx));
      btn.innerHTML =
        '<div>' +
        '<div class="receipt-id">' + escapeHtml(ev.id) + ' · ' + escapeHtml(ev.event_type) + '</div>' +
        '<div class="receipt-meta">' + escapeHtml(ev.payload.actor) + '</div>' +
        '</div>' +
        '<span class="status-pill">بصمة SHA-256</span>';
      btn.addEventListener('click', () => {
        selectedReceiptIdx = idx;
        renderReceipts();
        (receiptList.querySelectorAll('button')[idx] as HTMLButtonElement).focus();
      });
      receiptList.appendChild(btn);
    });

    const activeEv = originalChain[selectedReceiptIdx];
    if (activeEv) {
      receiptTable.innerHTML =
        '<tr><th>معرّف الإيصال</th><td class="en">' + escapeHtml(activeEv.id) + ' (Synthetic)</td></tr>' +
        '<tr><th>نوع الحدث</th><td>' + escapeHtml(activeEv.event_type) + '</td></tr>' +
        '<tr><th>الجهة المنفّذة</th><td>' + escapeHtml(activeEv.payload.actor) + '</td></tr>' +
        '<tr><th>التفاصيل</th><td>' + escapeHtml(activeEv.payload.detail) + '</td></tr>' +
        '<tr><th>الطابع الزمني</th><td class="en">' + escapeHtml(activeEv.created_at) + '</td></tr>' +
        '<tr><th>بصمة السابق (prevHash)</th><td><span class="mono-hash">' +
        (activeEv.previous_hash === null ? 'GENESIS' : activeEv.previous_hash) +
        '</span></td></tr>' +
        '<tr><th>بصمة هذا الإيصال (SHA-256)</th><td><span class="mono-hash">' + activeEv.hash + '</span></td></tr>';
    }
  }

  function cloneToIsolatedCopy() {
    isolatedCopy = structuredClone(originalChain);
    selectedCopyIdx = 0;
    updateCopyEditorFields();
  }

  function updateCopyEditorFields() {
    copySelectorBtns.forEach((btn) => {
      const active = Number(btn.dataset.copyIndex) === selectedCopyIdx;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const ev = isolatedCopy[selectedCopyIdx];
    if (!ev) return;
    copyActor.value = ev.payload.actor;
    copyDetail.value = ev.payload.detail;
  }

  // Stage 1: Create Event Action
  btnCreateEvent.addEventListener('click', () => {

    if (originalChain.length >= 2) {
      switchTab('verify');
      root.querySelector<HTMLElement>('#tab-verify')?.focus();
      return;
    }

    const actorVal = evActor.value.trim();
    const detailVal = evDetail.value.trim();
    if (!actorVal || !detailVal) {
      receiptsStatusLabel.textContent = 'يرجى تعبئة الجهة والتفاصيل';
      if (!actorVal) evActor.focus();
      else evDetail.focus();
      return;
    }

    const sequence = originalChain.length + 1;
    const id = 'EVT-0' + sequence;
    const ev: SyntheticEntry = {
      ...appendLedgerEntry({
        tenant_id: 'browser-synthetic-exercise',
        sequence_no: sequence,
        previous_hash: originalChain.at(-1)?.hash ?? null,
        event_type: evType.value,
        payload: { actor: actorVal, detail: detailVal, synthetic: true as const },
        created_at: new Date().toISOString(),
        created_by: 'synthetic-exercise',
      }),
      id,
    };
    originalChain.push(ev);
    selectedReceiptIdx = originalChain.length - 1;

    renderReceipts();
    if (originalChain.length === 1) {
      loadFormForStep(1);
    } else if (originalChain.length === 2) {
      cloneToIsolatedCopy();
    }
    syncStageAvailability();
  });

  // Presets
  presetChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      currentPreset = chip.dataset.preset as keyof typeof presets;
      presetChips.forEach(c => {
        c.classList.toggle('active', c === chip);
        c.setAttribute('aria-pressed', String(c === chip));
      });
      if (originalChain.length < 2) {
        loadFormForStep(originalChain.length);
      }
    });
  });

  // Reset Lab
  btnResetLab.addEventListener('click', () => {
    originalChain = [];
    isolatedCopy = [];
    selectedReceiptIdx = 0;
    selectedCopyIdx = 0;
    loadFormForStep(0);
    syncStageAvailability();
  });

  root.querySelector('#btn-copy-receipt')!.addEventListener('click', async () => {
    const receipt = originalChain[selectedReceiptIdx];
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify({
        id: receipt.id, hash: receipt.hash, previous_hash: receipt.previous_hash,
      }));
      receiptsStatusLabel.textContent = 'نُسخت البصمات.';
    } catch {
      receiptsStatusLabel.textContent = 'تعذر النسخ. البصمات متاحة في تفاصيل الإيصال.';
    }
  });

  // Stage 2: Verify Local Chain on Demand
  btnRunVerify.addEventListener('click', () => {
    if (originalChain.length < 2) return;

    const checks = [];
    const allValid = verifyLedgerChain(originalChain).state === 'VERIFIED';

    for (let i = 0; i < originalChain.length; i++) {
      const ev = originalChain[i];
      const expectedPrev = i === 0 ? null : originalChain[i - 1].hash;
      const prevOk = ev.previous_hash === expectedPrev;
      const recomputed = hashLedgerEvent(ev);
      const hashOk = recomputed === ev.hash;
      const ok = prevOk && hashOk;

      checks.push({
        id: ev.id,
        ok: ok,
        prevOk: prevOk,
        hashOk: hashOk,
        stored: ev.hash,
        recomputed: recomputed
      });
    }

    verifyStatusLabel.textContent = allValid ? 'السلسلة سليمة ومتطابقة' : 'تم رصد عدم تطابق';
    verifyEmpty.hidden = true;
    verifyResult.hidden = false;

    verifyResult.innerHTML =
      '<div class="verdict-header">' +
      '<span class="verdict-title">' + (allValid ? 'التحقق ناجح — السلسلة متماسكة' : 'فشل التحقق') + '</span>' +
      '<span class="status-pill">' + (allValid ? 'VALID' : 'INVALID') + '</span>' +
      '</div>' +
      '<ul class="reason-list">' +
      checks
        .map(
          (c, idx) =>
            '<li class="reason-item">' +
            '<span class="step-node">' + (c.ok ? '✓' : '!') + '</span>' +
            '<div>' +
            '<span class="reason-title">فحص ' + c.id + ' (' + (idx === 0 ? 'بداية السلسلة' : 'رابط مع EVT-01') + ')</span>' +
            '<span class="reason-desc">تطابق البصمة المحسوبة محلياً: ' +
            (c.hashOk ? 'نعم' : 'لا') +
            ' · تطابق الرابط السابق: ' +
            (c.prevOk ? 'نعم' : 'لا') +
            '<br><span class="mono-hash">' + shortHash(c.recomputed) + '</span></span>' +
            '</div>' +
            '</li>'
        )
        .join('') +
      '</ul>';
  });

  btnGoTamper.addEventListener('click', () => {
    switchTab('tamper');
    root.querySelector<HTMLElement>('#tab-tamper')?.focus();
  });

  // Stage 3: Isolated Copy Editing & Diff Check
  copySelectorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      // Save current edits to isolated copy before switching
      if (isolatedCopy[selectedCopyIdx]) {
        isolatedCopy[selectedCopyIdx].payload.actor = copyActor.value;
        isolatedCopy[selectedCopyIdx].payload.detail = copyDetail.value;
      }
      selectedCopyIdx = Number(btn.dataset.copyIndex);
      updateCopyEditorFields();
    });
  });

  btnRestoreCopy.addEventListener('click', () => {
    cloneToIsolatedCopy();
    tamperStatusLabel.textContent = 'تمت استعادة النسخة المطابقة للأصل';
    tamperEmpty.hidden = false;
    tamperResult.hidden = true;
  });

  btnCheckDiff.addEventListener('click', () => {
    if (originalChain.length < 2) return;

    // Commit current editor values to isolatedCopy
    isolatedCopy[selectedCopyIdx].payload.actor = copyActor.value.trim();
    isolatedCopy[selectedCopyIdx].payload.detail = copyDetail.value.trim();

    const report = [];
    const anyBroken = verifyLedgerChain(isolatedCopy).state !== 'VERIFIED';
    let prevRecomputed: string | null = null;

    for (let i = 0; i < isolatedCopy.length; i++) {
      const orig = originalChain[i];
      const copy = isolatedCopy[i];

      // Recompute hash of the edited copy using its stored prevHash
      const recomputedHash = hashLedgerEvent(copy);
      const payloadChanged = orig.payload.actor !== copy.payload.actor || orig.payload.detail !== copy.payload.detail;
      const hashMatchesStored = recomputedHash === orig.hash;
      const linkMatchesPrev = copy.previous_hash === prevRecomputed;


      report.push({
        id: orig.id,
        payloadChanged,
        hashMatchesStored,
        linkMatchesPrev,
        origActor: orig.payload.actor,
        copyActor: copy.payload.actor,
        origDetail: orig.payload.detail,
        copyDetail: copy.payload.detail,
        origHash: orig.hash,
        recomputedHash: recomputedHash
      });

      prevRecomputed = recomputedHash;
    }

    tamperEmpty.hidden = true;
    tamperResult.hidden = false;
    tamperStatusLabel.textContent = anyBroken ? 'تم اكتشاف تعديل وكسر في السلسلة' : 'النسخة مطابقة للأصل';

    const activeRep = report[selectedCopyIdx];
    tamperResult.innerHTML =
      '<div class="verdict-header">' +
      '<span class="verdict-title">' +
      (anyBroken ? 'تم كشف التعديل — السلسلة غير متطابقة' : 'لا يوجد فرق — النسخة مطابقة للأصل') +
      '</span>' +
      '<span class="status-pill ' + (anyBroken ? '' : 'outline') + '">' +
      (anyBroken ? 'TAMPERED' : 'UNCHANGED') +
      '</span>' +
      '</div>' +
      '<div class="compare-block">' +
      '<div class="compare-label"><span>النص الأصلي (' + activeRep.id + ')</span><span class="en">Original</span></div>' +
      '<div class="compare-text">' + escapeHtml(activeRep.origActor + ' — ' + activeRep.origDetail) + '</div>' +
      '</div>' +
      '<div class="compare-block">' +
      '<div class="compare-label"><span>النص في النسخة المنفصلة (' + activeRep.id + ')</span><span class="en">Edited Copy</span></div>' +
      '<div class="compare-text">' + escapeHtml(activeRep.copyActor + ' — ' + activeRep.copyDetail) + '</div>' +
      '</div>' +
      '<ul class="reason-list">' +
      report
        .map(
          (r) =>
            '<li class="reason-item">' +
            '<span class="step-node ' + (r.hashMatchesStored && r.linkMatchesPrev ? '' : 'pending') + '">' +
            (r.hashMatchesStored && r.linkMatchesPrev ? '✓' : '!') +
            '</span>' +
            '<div>' +
            '<span class="reason-title">' + r.id + ': ' +
            (r.payloadChanged
              ? 'تغيّر المحتوى وتغيّرت بصمة SHA-256'
              : !r.linkMatchesPrev
                ? 'انكسر الرابط مع الحدث السابق بسبب تغيّر بصمة EVT-01'
                : 'سليم ومطابق للأصل') +
            '</span>' +
            '<span class="reason-desc">البصمة الأصلية: <span class="mono-hash">' + shortHash(r.origHash) + '</span><br>' +
            'البصمة المحسوبة للنسخة: <span class="mono-hash">' + shortHash(r.recomputedHash) + '</span></span>' +
            '</div>' +
            '</li>'
        )
        .join('') +
      '</ul>';
  });

  loadFormForStep(0);
  switchTab('create');
  syncStageAvailability();
}
