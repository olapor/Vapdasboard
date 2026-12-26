# Trabajo a medias, sin probar

No forma parte de la aplicación. Son parches sobre commits de esta rama, sin `pnpm-lock.yaml`.

| Parche | Qué es | Se aplica sobre |
| --- | --- | --- |
| `subtitulos-automaticos.patch` | Subtítulos automáticos en el dispositivo | `aaa8605` |

Para recuperarlo: `git switch -c prueba <commit>`, `git apply <parche>`, `pnpm install`, probar y fusionar.
