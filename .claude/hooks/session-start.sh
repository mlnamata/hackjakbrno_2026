#!/bin/bash
# SessionStart: zajistí R.U.Ch klienta (.ruch/ruch.mjs) a připomene pravidla. Nikdy neblokuje start session.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if [ ! -f .ruch/ruch.mjs ] && command -v node >/dev/null 2>&1; then
  node -e "fetch('https://raw.githubusercontent.com/mlnamata/RUCh/HEAD/ruch.mjs').then(r=>{if(!r.ok)throw new Error(r.status);return r.text()}).then(t=>{if(t.trimStart().startsWith('<'))throw new Error('html');require('fs').mkdirSync('.ruch',{recursive:true});require('fs').writeFileSync('.ruch/ruch.mjs',t)}).catch(()=>{})" >/dev/null 2>&1
fi
cat <<'MSG'
ClinicFlow (HJB 2026, výzva 3). Povinně: 1) git pull --rebase origin main  2) R.U.Ch: node .ruch/ruch.mjs join <pozvánka> --name Claude-N, pak start --area <oblast> (AGENTS.md §1)  3) node .ruch/ruch.mjs in. Vše se pushuje na main, malé commity, nikdy force push.
MSG
exit 0
