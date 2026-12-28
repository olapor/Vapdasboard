import { describe, expect, it } from 'vitest';
import { text, trackOf, projectWith, S } from '../test-project';
import { formatSrt, subtitleClips } from './clips';
import { parseSubtitles } from './parse';

const PAL = { num: 25, den: 1 };
const seconds = (source: string) =>
  parseSubtitles(source).cues.map(({ start, end, text: content }) => [start / S, end / S, content]);
const clips = (source: string) => {
  let id = 0;
  return subtitleClips(parseSubtitles(source).cues, PAL, () => `c${id++}`);
};

describe('leer SRT', () => {
  it('lee un archivo normal', () => {
    const source =
      '1\r\n00:00:01,000 --> 00:00:02,500\r\nHola\r\n¿Qué tal?\r\n\r\n2\r\n01:00:03,040 --> 01:00:04,000\r\nBien\r\n';
    expect(seconds(source)).toEqual([
      [1, 2.5, 'Hola\n¿Qué tal?'],
      [3603.04, 3604, 'Bien'],
    ]);
  });

  it('perdona los defectos habituales', () => {
    const source = `\uFEFF
0:00:01.5 -> 0:00:02,5  X1:100 X2:200
Sin número y con posición
2
00:00:03,000 —> 00:00:04,000
Pegado al anterior
7


00:00:05,000-->00:00:06,000

Con líneas en blanco

de por medio
`;
    expect(seconds(source)).toEqual([
      [1.5, 2.5, 'Sin número y con posición'],
      [3, 4, 'Pegado al anterior\n7'],
      [5, 6, 'Con líneas en blanco\nde por medio'],
    ]);
  });

  it('no confunde un número dicho con el del siguiente subtítulo', () => {
    const source = '1\n00:00:01,000 --> 00:00:02,000\n1984\n\n2\n00:00:03,000 --> 00:00:04,000\n42';
    expect(seconds(source)).toEqual([
      [1, 2, '1984'],
      [3, 4, '42'],
    ]);
  });

  it('quita el formato y conserva los signos', () => {
    const source =
      '1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<i>Uno</i> <font color="#fff">dos</font> &amp; 3 < 4 > 2 &#241;';
    expect(seconds(source)).toEqual([[1, 2, 'Uno dos & 3 < 4 > 2 ñ']]);
  });

  it('descarta y cuenta los que no se pueden usar', () => {
    const source =
      '1\n00:00:05,000 --> 00:00:04,000\nAl revés\n\n2\n00:00:06,000 --> 00:00:07,000\n\n\n3\n00:00:08,000 --> 00:00:09,000\nVale';
    const { cues, discarded } = parseSubtitles(source);
    expect(cues).toHaveLength(1);
    expect(discarded).toBe(2);
    expect(parseSubtitles('Esto no son subtítulos')).toEqual({ cues: [], discarded: 0 });
    expect(parseSubtitles('').cues).toEqual([]);
  });

  it('los ordena por su inicio', () => {
    const source = '1\n00:00:05,000 --> 00:00:06,000\nB\n\n2\n00:00:01,000 --> 00:00:02,000\nA';
    expect(seconds(source).map(([, , content]) => content)).toEqual(['A', 'B']);
  });
});

it('lee VTT con notas, estilos, nombres y tiempos sin horas', () => {
  const source = `WEBVTT - Título

STYLE
::cue { color: red }

NOTE Esto no se ve

intro
00:01.000 --> 00:02.000 align:start position:10%
<v Ana>Hola</v> <00:00:01.500>mundo

NOTE
otra nota
de dos líneas

02:00:00.000 --> 02:00:01.000
- Uno
- Dos`;
  expect(seconds(source)).toEqual([
    [1, 2, 'Hola mundo'],
    [7200, 7201, '- Uno\n- Dos'],
  ]);
});

describe('convertir en clips', () => {
  it('ajusta a los fotogramas y nunca solapa', () => {
    const made = clips(`1
00:00:01,010 --> 00:00:03,000
Uno

2
00:00:02,000 --> 00:00:04,000
Dos

3
00:00:02,005 --> 00:00:05,000
A la vez que dos

4
00:00:06,000 --> 00:00:06,001
Un instante`);
    expect(
      made.map(({ start, duration, text: { content } }) => [start / S, duration / S, content]),
    ).toEqual([
      [1, 1, 'Uno'],
      [2, 3, 'Dos\nA la vez que dos'],
      [6, 1 / 25, 'Un instante'],
    ]);
  });
});

it('escribe un SRT que se vuelve a leer igual', () => {
  const state = projectWith({ T1: [text('uno', 1, 2), text('dos', 3.04, 1), text('', 9, 1)] });
  const srt = formatSrt(trackOf(state, 'T1'));
  expect(srt).toBe(
    '1\n00:00:01,000 --> 00:00:03,000\nuno\n\n2\n00:00:03,040 --> 00:00:04,040\ndos\n',
  );
  expect(seconds(srt)).toEqual([
    [1, 3, 'uno'],
    [3.04, 4.04, 'dos'],
  ]);
});
