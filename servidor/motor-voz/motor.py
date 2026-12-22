import json
import os
import sys
from pathlib import Path

canal = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8")
os.dup2(sys.stderr.fileno(), sys.stdout.fileno())

import soundfile
import torch
from qwen_tts import Qwen3TTSModel

carpeta = Path(sys.argv[1])
referencia = str(carpeta / "referencia.wav")
transcripcion = (carpeta / "referencia.txt").read_text(encoding="utf-8").strip()
modelo = Qwen3TTSModel.from_pretrained(
    "Qwen/Qwen3-TTS-12Hz-0.6B-Base", device_map="cpu", dtype=torch.float32
)


def generar(peticion):
    texto = peticion["texto"]
    salida = Path(peticion["salida"])
    if not isinstance(texto, str) or not 0 < len(texto) <= 600 or salida.suffix != ".wav":
        raise ValueError()
    audios, frecuencia = modelo.generate_voice_clone(
        text=texto,
        language="Spanish",
        ref_audio=referencia,
        ref_text=transcripcion,
        temperature=float(sys.argv[2]),
        top_p=float(sys.argv[3]),
        top_k=int(sys.argv[4]),
    )
    if frecuencia != 24000 or not len(audios[0]):
        raise ValueError()
    soundfile.write(salida, audios[0], frecuencia, subtype="PCM_16")
    return {"ok": True, "segundos": len(audios[0]) / frecuencia}


for linea in sys.stdin:
    try:
        respuesta = generar(json.loads(linea))
    except Exception:
        respuesta = {"ok": False, "motivo": "No se pudo narrar el párrafo"}
    print(json.dumps(respuesta), file=canal, flush=True)
