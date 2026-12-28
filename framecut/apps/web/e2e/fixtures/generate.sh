#!/usr/bin/env bash
# Regenera los archivos de prueba. Requiere FFmpeg con libx264, libx265 y libvpx.
set -euo pipefail
cd "$(dirname "$0")"
ff() { ffmpeg -v error -y "$@"; }
video="testsrc2=size=320x180:rate=25:duration=3"
tone="sine=frequency=440:sample_rate=48000:duration=3"
ff -f lavfi -i "$video" -f lavfi -i "$tone" -c:v libx264 -pix_fmt yuv420p -crf 32 -g 25 -c:a aac -b:a 64k h264-aac.mp4
ff -f lavfi -i "$video" -f lavfi -i "$tone" -c:v libvpx-vp9 -b:v 80k -c:a libopus -b:a 32k vp9-opus.webm
ff -f lavfi -i "$video" -c:v libx265 -x265-params log-level=error -pix_fmt yuv420p -crf 36 -tag:v hvc1 hevc.mp4
# Vídeo de móvil en vertical: se graba apaisado y se marca con giro. Sin audio.
ff -i h264-aac.mp4 -an -c copy tmp.mp4
ff -display_rotation 90 -i tmp.mp4 -c copy girado.mov
rm tmp.mp4
# Rojo, verde y azul, un segundo cada uno: permite saber qué instante se está viendo.
ff -f lavfi -i "color=red:s=320x180:r=25:d=1" -f lavfi -i "color=lime:s=320x180:r=25:d=1" -f lavfi -i "color=blue:s=320x180:r=25:d=1" \
  -filter_complex "[0][1][2]concat=n=3" -c:v libx264 -pix_fmt yuv420p -crf 20 -g 25 rgb.mp4
# Medio segundo de tono, medio de silencio.
ff -f lavfi -i "aevalsrc='if(lt(t,0.5),0.8*sin(2*PI*440*t),0)':s=44100:d=1" -b:a 64k tono-silencio.mp3
ff -f lavfi -i "color=orange:s=400x300" -frames:v 1 naranja.png
ff -f lavfi -i "testsrc2=s=300x200" -frames:v 1 foto.jpg
# Claqueta: destello blanco y pitido a la vez, durante 0,2 s al principio de cada segundo.
beep="aevalsrc='if(lt(mod(t,1),0.2),0.8*sin(2*PI*1000*t),0)':s=48000:d=4"
ff -f lavfi -i "color=white:s=320x180:r=25:d=4,drawbox=color=black:t=fill:enable='gte(mod(t,1),0.2)'" -f lavfi -i "$beep" \
  -c:v libx264 -pix_fmt yuv420p -crf 20 -g 100 -c:a aac -b:a 64k claqueta.mp4
# 1080p a 30 fps, con movimiento en toda la imagen, para medir la fluidez.
ff -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=6" -f lavfi -i "sine=frequency=330:sample_rate=48000:duration=6" \
  -c:v libx264 -preset slow -pix_fmt yuv420p -crf 40 -g 60 -c:a aac -b:a 48k hd30.mp4
head -c 4000 h264-aac.mp4 > cortado.mp4
echo "esto no es un vídeo" > falso.mp4
