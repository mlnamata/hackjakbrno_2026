#!/usr/bin/env bash
# Sestřih úvodního videa „S námi“ (prezentace/02 §1) z nahrávek capture/intro.cjs a grafiky capture/assets.cjs.
# Časy v raw nahrávkách: vyplnění tabletu od 1,3 s, odeslání 6,9 s; upozornění u lékaře se objeví v timeline „toast“.
# Použití: TOAST=21.0 bash prezentace/capture/build-intro.sh   (TOAST = čas upozornění v doctor.webm v sekundách)
set -euo pipefail
cd "$(dirname "$0")/../out"
B=build R=raw TOAST="${TOAST:-21.0}"
D0=$(python3 -c "print(round($TOAST-0.8,2))"); Z0=$(python3 -c "print(round($TOAST+0.8,2))")
ffmpeg -v error -y -loop 1 -t 1.8 -i $B/title.png -vf "fps=30,format=yuv420p,fade=t=in:st=0:d=0.3:color=white,fade=t=out:st=1.5:d=0.3:color=white" -c:v libx264 -crf 18 $B/a_title.mp4
ffmpeg -v error -y -loop 1 -i $B/tablet-bg.png -ss 1.3 -t 5.6 -i $R/tablet.webm -i $B/ff.png -filter_complex "[1:v]fps=30,setpts=(PTS-STARTPTS)/4,scale=1240:862[t];[0:v][t]overlay=340:109:shortest=1[v1];[v1][2:v]overlay=1640:80,format=yuv420p" -t 1.4 -r 30 -c:v libx264 -crf 18 $B/b_fill.mp4
ffmpeg -v error -y -loop 1 -i $B/tablet-bg.png -ss 6.9 -t 1.8 -i $R/tablet.webm -filter_complex "[1:v]fps=30,setpts=PTS-STARTPTS,scale=1240:862[t];[0:v][t]overlay=340:109:shortest=1,format=yuv420p" -t 1.8 -r 30 -c:v libx264 -crf 18 $B/c_submit.mp4
ffmpeg -v error -y -ss "$D0" -t 1.6 -i $R/doctor.webm -vf "fps=30,setpts=PTS-STARTPTS,format=yuv420p" -c:v libx264 -crf 18 $B/d_doctor.mp4
ffmpeg -v error -y -ss "$Z0" -t 2.6 -i $R/doctor.webm -vf "fps=30,setpts=PTS-STARTPTS,zoompan=z='min(1+0.04*on\,2.2)':x='min(max(1699-iw/zoom/2\,0)\,iw-iw/zoom)':y='min(max(1013-ih/zoom/2\,0)\,ih-ih/zoom)':d=1:s=1920x1080:fps=30,format=yuv420p" -c:v libx264 -crf 18 $B/e_zoom.mp4
printf "file 'a_title.mp4'\nfile 'b_fill.mp4'\nfile 'c_submit.mp4'\nfile 'd_doctor.mp4'\nfile 'e_zoom.mp4'\n" > $B/list.txt
ffmpeg -v error -y -f concat -safe 0 -i $B/list.txt -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart intro.mp4
ffmpeg -v error -y -sseof -0.1 -i intro.mp4 -frames:v 1 intro-poster.png   # záloha do decku: poslední snímek
echo "hotovo: prezentace/out/intro.mp4"
