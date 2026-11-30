import { scanAll } from '../../shared/firewall-policy.mjs';
import { evaluateToolCall } from './agent-registry.mjs';
import { evaluate } from './core.mjs';
import { protectText } from '../secure-chat/policy.mjs';
import { approvedProvider, PROVIDER_TIMEOUT_MS } from './provider.mjs';
import { policyReference, decisionFingerprint } from './binding.mjs';
import { reviewBindingVersion, reviewBound, verifyHumanApproval } from './escalation.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fingerprint = /^[0-9a-f]{64}$/;
const policyVersionFormat = /^[a-zA-Z0-9_.:-]{1,120}$/;

// Called only after the mandatory policy decision AND Kernel audit COMMIT.
// The HTTP layer never receives the server-only forwarding text. There is no
// client decision token, arbitrary URL, alternate prompt or provider override.
// Fail-closed order: Kernel ALLOW + durable binding are required before any
// provider lookup, and only ALLOW/REDACT may cross the provider boundary.
// `resolveProvider` is a server-only verification seam. It is used by the local
// harness and never by the HTTP route; an injected adapter is accepted only when it
// declares `localSandbox:true` and `external:false`, so injection cannot enable a
// real provider that the approved registry did not authorise.
export async function enforceDecision({ decision, tenantId, actorUserId, requestId, policyVersion, requestFingerprint, forwardText, kernelPolicy, escalation, outputRules, toolSimulation = false, boundTool = null, departmentId = null, dependencies, contract_version }, { resolveProvider = null } = {}) {
  const base = {
    decision,
    policy: kernelPolicy ? { decision: kernelPolicy.decision, action: kernelPolicy.action ?? null, reason: kernelPolicy.reason, obligations: kernelPolicy.obligations ?? [], mandatory: kernelPolicy.mandatory === true, policies: kernelPolicy.policies ?? [], warnings: kernelPolicy.warnings ?? [] } : null,
    request_id: requestId ?? null,
    policy_version: policyVersion ?? null,
    request_fingerprint: requestFingerprint ?? null,
    dependencies, contract_version,
    persisted: true, tool_simulation: toolSimulation, external_action_executed: false, execution_status: 'NOT_EXECUTED',
  };
  // DENY is the final state; nothing downstream may soften it.
  if (decision.action === 'DENY') return { ...base, httpStatus: 403, code: 'POLICY_BLOCKED', message: 'حُجب الطلب قبل أي استدعاء لمزود AI.' };
  // A human decision satisfies REQUEST_APPROVAL only. It never lifts a Kernel block, so
  // every remaining path (including ESCALATE) requires a stored Kernel ALLOW first.
  if (!kernelPolicy || kernelPolicy.decision !== 'ALLOW') {
    return { ...base, httpStatus: 409, code: 'KERNEL_POLICY_REQUIRED', message: 'لا يوجد قرار Kernel ALLOW صالح لهذه العملية؛ لم يُرسل الطلب ولم يُنشأ طلب مراجعة.' };
  }
  // ESCALATE needs an independent human decision. A review request may exist only
  // when an approved server integration is configured; otherwise this stops here.
  // In both cases nothing has been sent to a provider and nothing will be.
  if (decision.action === 'ESCALATE') {
    // A review request is accepted only when the server-side integration says it
    // belongs to this decision, tenant, request UUID and policy version. A review
    // for another cycle is not evidence of approval for this one.
    const binding = escalation?.requested === true ? escalation.binding : null;
    const reviewBindingValid = binding?.version === reviewBindingVersion
      && binding.tenantId === tenantId
      && binding.decisionId === decision.id
      && binding.requestId === requestId
      && binding.policyVersion === policyVersion
      && binding.requestFingerprint === requestFingerprint
      && reviewBound(escalation.review, tenantId,
        { decisionId: decision.id, requestId, policyVersion, requestFingerprint },
        { operationType: escalation.operation_type });
    if (escalation?.requested === true && !reviewBindingValid) {
      return { ...base, httpStatus: 503, code: 'HUMAN_GATE_REVIEW_UNBOUND',
        execution_status: 'BLOCKED', blocked_reason: 'REVIEW_BINDING_MISMATCH', review_required: true,
        integration: { code: 'HUMAN_GATE_CONFIGURED', configured: true, operation_type: escalation.operation_type ?? null },
        message: 'طلب المراجعة لا يطابق هذا القرار أو نسخته السياسية؛ لم يُرسل الطلب إلى أي مزود ولم يُعتمد كموافقة.' };
    }
    // Even a supplied approval is only usable if it is bound to this exact request,
    // policy version, fingerprint and tenant and is still active. A mismatch is a
    // refusal, never a silent allow.
    const approval = verifyHumanApproval(escalation, { tenantId, decisionId: decision.id, requestId, policyVersion, requestFingerprint });
    if (approval.state === 'INVALID') {
      return { ...base, httpStatus: 409, code: 'HUMAN_APPROVAL_BINDING_INVALID',
        execution_status: 'BLOCKED', blocked_reason: approval.reason, approval_bound: false,
        message: 'الموافقة البشرية لا تطابق هذا الطلب أو انتهت أو استُخدمت مسبقًا؛ لم يُرسل الطلب إلى أي مزود.' };
    }
    if (approval.state === 'BOUND') {
      // This route has no approved integration to execute an approved human action.
      // Returning success or forwarding here would turn an approval into an execution.
      return { ...base, httpStatus: 409, code: 'HUMAN_APPROVAL_PRESENT_NOT_EXECUTED',
        execution_status: 'BLOCKED', blocked_reason: 'EXECUTION_INTEGRATION_NOT_CONFIGURED',
        approval_bound: true, review_required: false,
        message: 'الموافقة البشرية مربوطة بهذا الطلب، لكن مسار تنفيذ الموافقة المعتمد غير مهيأ؛ لم يُرسل الطلب إلى أي مزود.' };
    }
    if (escalation?.requested === true && escalation.review) {
      return { ...base, httpStatus: 202, code: 'REVIEW_PENDING', dependencyStatus: 'available', review_required: true,
        review: escalation.review, integration: { code: escalation.code, configured: true, operation_type: escalation.operation_type },
        message: 'أُنشئ طلب مراجعة بشرية معلق. لم يُرسل الطلب إلى أي مزود، ولن يُرسل قبل اعتماد مستقل يعيد التحقق من الربط.' };
    }
    return { ...base, httpStatus: 409, code: 'HUMAN_GATE_NOT_CONFIGURED', dependencyStatus: escalation?.dependencyStatus ?? 'not configured', review_required: true,
      integration: escalation?.configured === false ? { code: escalation.code, configured: false, reason: escalation.reason ?? null } : { code: 'HUMAN_GATE_NOT_CONFIGURED', configured: false, reason: 'NO_APPROVED_REVIEW_INTEGRATION' },
      message: 'القرار يتطلب موافقة بشرية، وتكامل Human Gate غير مهيأ لهذه النسخة؛ لم يُنشأ طلب ولم يُرسل الطلب إلى أي مزود.' };
  }
  // WARN is a conditional state, never an unconditional allow. Without an
  // approved warning policy the guard refuses to forward it.
  if (decision.action === 'WARN' || decision.warning_held === true
    || kernelPolicy.obligations?.includes('WARN') || kernelPolicy.warnings?.length) {
    return { ...base, httpStatus: 409, code: 'WARNING_NOT_FORWARDED',
      message: 'سجّل الفحص تحذيرًا سياسيًا؛ التحذير لا يسمح بالتمرير التلقائي، لذلك لم يُرسل الطلب.' };
  }
  if (!['ALLOW', 'REDACT'].includes(decision.action) || (!toolSimulation && (typeof forwardText !== 'string' || !forwardText.length))) {
    return { ...base, httpStatus: 503, code: 'INVALID_GUARD_DECISION', message: 'تعذر تطبيق القرار؛ لم يُرسل الطلب.' };
  }
  // The early Kernel check above already covers this path; the assertion stays as
  // defense in depth for a future caller that changes the order.
  if (!kernelPolicy || kernelPolicy.decision !== 'ALLOW') {
    return { ...base, httpStatus: 409, code: 'KERNEL_POLICY_REQUIRED', message: 'لا يوجد قرار Kernel ALLOW صالح لهذه العملية؛ لم يُرسل الطلب.' };
  }
  // The durable decision must carry an intact tenant/policy/request binding.
  // Recompute both the Kernel policy reference and the fingerprint from the actual
  // policy evidence/outcome: a mismatch is a server integrity failure, not an allow.
  if (!uuid.test(tenantId ?? '') || !uuid.test(actorUserId ?? '') || !uuid.test(requestId ?? '')
    || !policyVersionFormat.test(policyVersion ?? '') || !fingerprint.test(requestFingerprint ?? '')) {
    return { ...base, httpStatus: 503, code: 'EXECUTION_BINDING_REQUIRED', message: 'تعذر التحقق من ربط القرار بالطلب والنسخة السياسية؛ لم يُرسل الطلب.' };
  }
  const expectedPolicy = policyReference(kernelPolicy, outputRules ?? []);
  const expectedFingerprint = decisionFingerprint({
    tenantId, actorUserId, requestId, policyVersion: expectedPolicy, enforced: true, toolCall: boundTool, departmentId,
    result: { ...decision, rule_id: decision.rule_id ?? null, rule_version: decision.rule_version ?? null },
  });
  if (policyVersion !== expectedPolicy || requestFingerprint !== expectedFingerprint) {
    return { ...base, httpStatus: 503, code: 'EXECUTION_BINDING_MISMATCH', message: 'بصمة القرار أو نسخة السياسة لا تطابق الطلب المحفوظ؛ لم يُرسل الطلب.' };
  }
  if (toolSimulation || boundTool || decision.matcher_id?.startsWith('agent-')) {
    const registered = evaluateToolCall(boundTool);
    if (!toolSimulation || registered.action !== 'ALLOW' || decision.action !== 'ALLOW'
      || registered.matcher_id !== decision.matcher_id || registered.matcher_version !== decision.matcher_version) {
      return { ...base, httpStatus: 403, code: 'POLICY_BLOCKED', message: 'حُجبت محاكاة الأداة قبل أي تنفيذ.' };
    }
    return { ...base, httpStatus: 200, code: 'TOOL_SIMULATED', execution_status: 'SIMULATED',
      response_text: 'محاكاة قراءة تقرير اصطناعي.' };
  }
  const injected = typeof resolveProvider === 'function';
  const provider = (injected ? resolveProvider : approvedProvider)(tenantId);
  // An injected adapter is usable only as a non-network sandbox; the approved
  // registry path is usable only for an entry that declares `external:true`.
  // Anything else is treated exactly like a missing provider: no call, fail closed.
  const localSandbox = injected && provider?.localSandbox === true && provider?.external === false;
  if (!provider || (injected ? !localSandbox : provider.external !== true)) {
    return { ...base, httpStatus: 503, code: 'PROVIDER_NOT_CONFIGURED', message: 'حُفظ قرار السياسة، لكن لا توجد جهة AI معتمدة ومهيأة لهذه المؤسسة؛ لم يُرسل الطلب.' };
  }
  const controller = new AbortController();
  let timer;
  try {
    // Only evaluated output is available to the adapter, never the raw request.
    // The approved model/region/tenant travel with the call so an adapter cannot
    // pick a different destination, and no request field can override them.
    // No automatic retries or fallback to another provider.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('PROVIDER_TIMEOUT')); }, PROVIDER_TIMEOUT_MS);
    });
    const call = Object.freeze({
      text: forwardText, signal: controller.signal,
      tenantId, model: provider.model, region: provider.region,
      approvalReference: provider.approvalReference ?? null, localSandbox,
    });
    const output = await Promise.race([provider.generate(call), deadline]);
    if (typeof output !== 'string' || output.length > 16000) throw new Error('INVALID_PROVIDER_RESPONSE');
    const filtered = evaluateOutput(output, outputRules);
    if (!filtered.allowed) return {...base,httpStatus:422,code:'OUTPUT_BLOCKED',external_action_executed:!localSandbox,execution_status:'OUTPUT_BLOCKED',
      output_evidence: filtered.evidence ?? null, output_length: output.length};
    // A local sandbox never leaves the process, so it must never be reported as an
    // external execution or as EXECUTED.
    if (localSandbox) return { ...base, external_action_executed: false, execution_status: 'LOCAL_SANDBOX_COMPLETED',
      provider_kind: 'LOCAL_SANDBOX', response_text: filtered.text, httpStatus: 200, output_evidence: filtered.evidence ?? null };
    return { ...base, external_action_executed: true,
      execution_status: decision.action === 'REDACT' ? 'REDACTED_AND_EXECUTED' : 'EXECUTED',
      response_text: filtered.text, httpStatus: 200, output_evidence: filtered.evidence ?? null };
  } catch {
    // For an external adapter a timeout cannot prove that the provider did not
    // receive the request. A local sandbox has no egress, so the truthful state is
    // NOT_EXECUTED rather than UNKNOWN.
    if (localSandbox) return { ...base, external_action_executed: false, execution_status: 'NOT_EXECUTED',
      code: 'LOCAL_SANDBOX_FAILED', message: 'فشل المحوّل المحلي بلا شبكة؛ لم يُرسل أي نص خارجي ولا توجد إعادة تلقائية.' };
    return { ...base, external_action_executed: null, execution_status: 'UNKNOWN', httpStatus: 503,
      code: 'PROVIDER_UNAVAILABLE', message: 'تعذر تأكيد نتيجة المزود؛ قد يكون الطلب وصل. لا تعِد الإرسال تلقائيًا.' };
  } finally { clearTimeout(timer); }
}

function outputEvidence(result) {
  return Object.freeze({
    action: result.action, reason: result.reason,
    rule_id: result.rule_id ?? null, rule_version: result.rule_version ?? null,
    matcher_id: result.matcher_id ?? null, matcher_version: result.matcher_version ?? null,
  });
}

export function evaluateOutput(output, rules) {
  try {
    // Evaluate the complete output; never truncate around a possible match.
    if(typeof output!=='string'||output.length>4000||!Array.isArray(rules)) return Object.freeze({allowed:false,reason:'OUTPUT_INVALID',
      evidence:Object.freeze({action:'DENY',reason:'OUTPUT_INVALID',rule_id:null,rule_version:null,matcher_id:null,matcher_version:null})});
    // Credentials never cross the release boundary, even when a tenant ALLOW or
    // REDACT rule would otherwise win. Encoded credentials are screened too.
    const normalized=output.normalize('NFKC');
    const baseline=scanAll(normalized).find(rule => rule.id === 'credential' || rule.id === 'encoded-credential');
    if (baseline) return Object.freeze({allowed:false,reason:'OUTPUT_CREDENTIAL',
      evidence:Object.freeze({action:'DENY',reason:'OUTPUT_CREDENTIAL',rule_id:null,rule_version:null,
        matcher_id:baseline.id,matcher_version:baseline.version})});
    const result=evaluate(normalized,rules,{enforce:true,requireTenantMatch:true});
    if(result.warning_held || !['ALLOW','REDACT'].includes(result.action)) return Object.freeze({allowed:false,
      reason: result.reason === 'NO_ACTIVE_POLICY' ? 'OUTPUT_POLICY_UNAVAILABLE' : 'OUTPUT_POLICY_BLOCK',
      evidence: outputEvidence(result)});
    return Object.freeze({allowed:true,...protectText(result.output),evidence:outputEvidence(result)});
  } catch { return Object.freeze({allowed:false,reason:'OUTPUT_SCREENING_FAILED',
    evidence:Object.freeze({action:'DENY',reason:'OUTPUT_SCREENING_FAILED',rule_id:null,rule_version:null,matcher_id:null,matcher_version:null})}); }
}
