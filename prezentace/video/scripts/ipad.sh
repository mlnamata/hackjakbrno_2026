#!/usr/bin/env bash
# Video pro iPad 11 na stole u řečníka (kompozice IpadForm, 2360×1640, 60 fps, bez zvuku).
# Vyrenderuje animaci (Dotazník spavosti → vyplnění → velké Odeslat) a za ni zřetězí smyčku pulzu tlačítka,
# aby „Odeslat“ zůstalo na obrazovce, dokud na něj řečník neklepne.
#   cd prezentace/video && bash scripts/ipad.sh [minuty celkem, výchozí 5]
# Bez sítě: REMOTION_BROWSER=/cesta/k/chrome-headless-shell (jinak Remotion stahuje vlastní prohlížeč).
# Výstup: ../out/ipad/clinicflow-ipad-dotaznik.mp4 + poster (poslední snímek) .png
set -euo pipefail
cd "$(dirname "$0")/.."

MIN=${1:-5}
PERIOD=120 # = IPAD_PERIOD v src/Ipad.tsx (2 s při 60 fps); smyčka = posledních PERIOD snímků kompozice
OUT=../out/ipad
TMP=$OUT/tmp
mkdir -p "$TMP"
ARGS=(--muted --codec=h264 --crf=16 --image-format=png --pixel-format=yuv420p --concurrency=4)
[[ -n "${REMOTION_BROWSER:-}" ]] && ARGS+=(--browser-executable="$REMOTION_BROWSER")

npx remotion render src/index.ts IpadForm "$TMP/main.mp4" "${ARGS[@]}"
N=$(ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$TMP/main.mp4")
npx remotion render src/index.ts IpadForm "$TMP/loop.mp4" "${ARGS[@]}" --frames=$((N - PERIOD))-$((N - 1))

# main + smyčka × K (bez překódování; oba soubory mají stejné nastavení kodéru)
K=$(( (MIN * 60 * 60 - N) / PERIOD ))
{ echo "file 'main.mp4'"; for _ in $(seq 1 "$K"); do echo "file 'loop.mp4'"; done; } > "$TMP/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$TMP/list.txt" -c copy -movflags +faststart "$OUT/clinicflow-ipad-dotaznik.mp4"
npx remotion still src/index.ts IpadForm "$OUT/clinicflow-ipad-dotaznik-poster.png" --frame=$((N - PERIOD)) \
  ${REMOTION_BROWSER:+--browser-executable="$REMOTION_BROWSER"}
rm -rf "$TMP"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$OUT/clinicflow-ipad-dotaznik.mp4"
