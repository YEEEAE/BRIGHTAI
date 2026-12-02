# Additional verification — 2026-12-03

## Ledger

On the public synthetic lab, after adding one synthetic event, the clean verification status said the newly created copy was consistent and unsigned and did not establish prior history or source identity. With the tamper checkbox enabled it reported `FAILED` and detected tampering in the modified copy while the original remained consistent. This closes the two previously inconclusive UI observations only. [Evidence](ledger-verified-states.json).

## Human Gate linked escalation

The public lab produced `ESCALATE` for the selected Firewall sample. After switching to Human Gate and waiting 1.5 seconds, its source selector contained only the independent-review option; the selected event was not offered and the pending count remained zero. [Evidence](linked-escalation-observation.json). This single observed flow warrants reproduction and source investigation; it does not establish behavior of authenticated enterprise services.

## Local unauthenticated surfaces

The existing Astro process identified by the project's startup message had working directory `/Users/yzydalshmry/Desktop/BRIGHTAI` as reported by `lsof`; process command could not be read (`ps`: operation not permitted). Its exact loaded revision and configuration were not proven. GET-only browser observations at 127.0.0.1:4321: `/app/`, `/app/kernel/`, `/app/firewall/`, `/app/risk-engine/`, `/app/human-gate/`, `/app/ledger/`, `/app/secure-chat/`, `/app/operator/trials/`, `/app/trial/`, `/auth/sign-up/` all rendered HTTP 200 shells. Auth and database were shown as unconfigured, and product access as unavailable. No credentials were entered and no data submitted. [Access](local-access-survey.json), [products](local-product-survey.json). These observations cannot replace authenticated tests, nor establish deployed state.

## Additional visual sample

Manually viewed the scrolled desktop guide start, research article mobile and resources desktop. Guide uses a persistent chapter/section navigation rail, article column, progress marks and framed pixel rocket; resources uses a featured announcement followed by three-column cards and recurring floral CTA. The long mobile research capture was downscaled by the viewer and cannot support a detailed readability conclusion; it showed stacked narrative and analytical chart cards. These are representative page-family observations, not manual inspection of all pages and viewports.

## Outstanding

The requested exhaustive visual and interaction assessment is not complete: other screenshot states, all reference controls, reduced-motion mobile comparisons and authenticated journeys are not verified. The live domain's protected routes returned 404; local auth is unconfigured. An isolated identified target and authorized synthetic credentials are necessary for authenticated testing. No application files or production services were modified.
