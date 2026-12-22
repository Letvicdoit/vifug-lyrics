#!/usr/bin/env bash
# Append the Vifug logo outro to a video. Works with or without an audio track.
# Usage: add_outro.sh IN.mp4 OUT.mp4 [OUTRO.mp4]
#
# OUTRO defaults to outro.mp4 beside this script: the 5-second logo reveal
# (light streaks, the mark, then the wordmark) that closes every guide video.
#
# The outro is first encoded exactly the way the guide videos are (H.264 high,
# CRF 20, 3 refs, 3 B-frames, 1280x720 at 25 fps, AAC 48 kHz mono). When the
# result's stream headers match the video's, the two are joined without
# re-encoding the recording: no quality lost, and seconds instead of minutes.
# Anything else is re-encoded once, at the same settings.
#
# Run it once per video, on the finished recording (after add_intro.sh).
set -euo pipefail
IN="$1"; OUT="$2"; OUTRO="${3:-$(dirname "$0")/outro.mp4}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
X264=(-c:v libx264 -preset medium -crf 20 -x264-params ref=3:bframes=3:keyint=250 -profile:v high -pix_fmt yuv420p -video_track_timescale 12800)
HAS_A=$(ffprobe -v error -select_streams a -show_entries stream=codec_name -of csv=p=0 "$IN" | wc -l)

# A light denoise: the reveal's film grain is most of its size and none of its look.
ffmpeg -v error -y -i "$OUTRO" -vf "fps=25,scale=1280:720,hqdn3d=4:3:6:4,format=yuv420p,setsar=1" "${X264[@]}" \
  -c:a aac -ar 48000 -ac 1 -b:a 96k "$TMP/seg.mp4"

sig() { ffprobe -v error -show_entries stream=codec_name,extradata,time_base,sample_rate,channels,width,height -show_data -of compact "$1" | md5sum; }
if [ "$HAS_A" -gt 0 ] && [ "$(sig "$IN")" = "$(sig "$TMP/seg.mp4")" ]; then
  printf "file '%s'\nfile '%s'\n" "$(realpath "$IN")" "$TMP/seg.mp4" > "$TMP/list.txt"
  ffmpeg -v error -y -f concat -safe 0 -i "$TMP/list.txt" -c copy -movflags +faststart "$OUT"
  echo "joined without re-encoding" >&2
elif [ "$HAS_A" -gt 0 ]; then
  ffmpeg -v error -y -i "$IN" -i "$TMP/seg.mp4" \
    -filter_complex "[0:v]fps=25,scale=1280:720,format=yuv420p,setsar=1[mv];[1:v]setsar=1[ov];[mv][ov]concat=n=2:v=1:a=0[v];[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[ma];[1:a]aformat=sample_fmts=fltp:channel_layouts=mono[oa];[ma][oa]concat=n=2:v=0:a=1[a]" \
    -map "[v]" -map "[a]" "${X264[@]}" -c:a aac -ar 48000 -b:a 96k -movflags +faststart "$OUT"
  echo "re-encoded (the video's settings differ from the guide videos')" >&2
else
  ffmpeg -v error -y -i "$IN" -i "$TMP/seg.mp4" \
    -filter_complex "[0:v]fps=25,scale=1280:720,format=yuv420p,setsar=1[mv];[1:v]setsar=1[ov];[mv][ov]concat=n=2:v=1:a=0[v]" \
    -map "[v]" -map 1:a "${X264[@]}" -c:a aac -ar 48000 -b:a 96k -movflags +faststart "$OUT"
  echo "re-encoded (no sound track; the outro's sound is used)" >&2
fi
