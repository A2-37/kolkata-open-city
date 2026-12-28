#!/usr/bin/env bash
# sheet.sh prefix count cols : contact sheet
i=(); for ((k=0;k<$2;k++)); do i+=(-i "$1-$k.jpg"); done
f=""; for ((k=0;k<$2;k++)); do f+="[$k:v]"; done
ffmpeg -v error -y "${i[@]}" -filter_complex "${f}concat=n=$2:v=1,scale=960:-1,tile=${3:-2}x$(( ($2+${3:-2}-1)/${3:-2} ))" -frames:v 1 "$1.jpg"
