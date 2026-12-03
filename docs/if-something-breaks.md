# If something breaks (read this first, then fix only what it names)

0. **An email from GitHub says "Run failed":** open https://raw.githubusercontent.com/imetrobert/ai-with-robert-invoicing-system/main/docs/LAST-RED-RUN.md (the error lines, saved automatically) and https://raw.githubusercontent.com/imetrobert/aiwithrobert-root/main/docs/WORKFLOW-ERRORS.md, then follow only the row for this repo and workflow.
1. **A red check or an email from GitHub:** Actions tab, open the failed run, read the last 20 lines of the red step. "Pages build and deployment" red once: re-run the job (usually a transient GitHub error).
2. **A pull request (for example from Dependabot) has a red "PR build check" or "Checks":** do not merge it; open the red step and fix or close the PR.
3. **"Checks" red:** a price in `src/lib/services.js` no longer equals the Business site (`python3 scripts/check_prices.py`), or money/tax/due-date code changed (`node scripts/check_money.mjs`, `node scripts/check_due_and_export.mjs`). Fix whichever side is wrong; never edit a check to make it pass.
4. **Phone still shows old invoices layout or emails:** the Home Screen app is cached; reload in Safari. Deploy is automatic on merge to `main`.
5. **Emails not sending:** EmailJS quota (200 per cycle, resets on the 10th) or keys: see `RUNBOOK.md` "If something breaks" and `docs/KEYS.md` in imetrobert/aiwithrobert-root.
6. **A new table or migration:** must include explicit Data API grants in the same file (see CLAUDE.md); run it by hand in Supabase before deploying.
