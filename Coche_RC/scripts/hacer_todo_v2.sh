#!/bin/bash
# v2: geometria -> placas -> laminado -> renders -> revision
set -e
cd "$(dirname "$0")"
python3 generar_v2.py
python3 placas_v2.py
python3 laminar_v2.py
python3 renders_v2.py
python3 verificar_v2.py "${1:-2}"
python3 generar_extras.py
python3 placas_extras.py
python3 renders_extras.py
python3 verificar_extras.py
