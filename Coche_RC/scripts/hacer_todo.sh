#!/bin/bash
# Regenera todo: geometria -> placas -> laminado -> renders -> revision
set -e
cd "$(dirname "$0")"
python3 generar_coche.py
python3 placas.py
python3 laminar.py
python3 renders.py
python3 verificar.py "${1:-2}"
