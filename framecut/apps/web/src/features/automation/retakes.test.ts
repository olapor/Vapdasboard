import { describe, expect, test } from 'vitest';
import { FLICKS_PER_SECOND } from '@framecut/core';
import type { SpokenWord } from '@framecut/core';
import { findRetakes } from './retakes';

/** Tres palabras por segundo. Un número entre corchetes es una pausa: «Hola [1.2] mundo». */
function say(script: string): SpokenWord[] {
  let time = 0.5;
  return script.split(/\s+/).flatMap((text) => {
    const pause = /^\[([\d.]+)\]$/.exec(text)?.[1];
    if (pause !== undefined) {
      time += Number(pause);
      return [];
    }
    const word = { start: time, end: time + 0.3, text: ` ${text}` };
    time += 0.33;
    return [word];
  });
}

/** Lo que queda después de quitar lo que sobra. */
function keep(script: string): string {
  const words = say(script);
  const ranges = findRetakes(words);
  return words
    .filter(({ start, end }) => {
      const middle = ((start + end) / 2) * FLICKS_PER_SECOND;
      return !ranges.some((range) => middle >= range.start && middle < range.end);
    })
    .map(({ text }) => text)
    .join('')
    .trim();
}
const plain = (script: string) => script.replace(/\s*\[[\d.]+\]/g, '');

describe('se queda con la última toma', () => {
  test.each([
    [
      'una frase a medias',
      'Hola a todos. Hoy os voy a enseñar a hacer [1] Hoy os voy a enseñar a hacer una tarta de queso.',
      'Hola a todos. Hoy os voy a enseñar a hacer una tarta de queso.',
    ],
    [
      'una palabra cortada',
      'Lo primero que tenéis que prepa... [0.8] Lo primero que tenéis que preparar es la masa.',
      'Lo primero que tenéis que preparar es la masa.',
    ],
    [
      'solo tres palabras y puntos suspensivos',
      'Vamos allá. Lo más importante... [0.9] Lo más importante es la temperatura del horno.',
      'Vamos allá. Lo más importante es la temperatura del horno.',
    ],
    [
      'la frase entera dos veces, con otras tildes y una palabra mal oída',
      'Esta batería dura casi doce horas con el móbil encendido. [1.2] esta bateria dura casi doce horas con el móvil encendido. Y carga rápido.',
      'esta bateria dura casi doce horas con el móvil encendido. Y carga rápido.',
    ],
    [
      'una palabra equivocada a mitad',
      'En este vídeo vamos a cambiar el aceite de la moto y [1] En este vídeo vamos a revisar el aceite de la moto y los frenos.',
      'En este vídeo vamos a revisar el aceite de la moto y los frenos.',
    ],
    [
      'cuando avisa de que se ha equivocado',
      'Para cambiar la rueda necesitas un destornillador. No, perdón, otra vez. [0.8] Para cambiar la rueda necesitas una llave de cruz.',
      'Para cambiar la rueda necesitas una llave de cruz.',
    ],
    [
      'tres intentos y un trozo suelto',
      'Bienvenidos. Hoy vamos a ver tres trucos para [1] Hoy vamos a... [0.8] Hoy vamos a ver tres [1.1] Hoy vamos a ver tres trucos para ahorrar luz. El primero es sencillo.',
      'Bienvenidos. Hoy vamos a ver tres trucos para ahorrar luz. El primero es sencillo.',
    ],
    [
      'varias frases repetidas de una vez',
      'Soy Ana y tengo una panadería. Cada mañana abrimos a las [1.5] Soy Ana y tengo una panadería. Cada mañana abrimos a las siete.',
      'Soy Ana y tengo una panadería. Cada mañana abrimos a las siete.',
    ],
  ])('%s', (_, script, expected) => {
    expect(keep(script)).toBe(expected);
  });

  test('con la pausa metida dentro de la última palabra, como hace el modelo', () => {
    const words = say('Hoy os voy a enseñar Hoy os voy a enseñar un truco.');
    const moved = words.map((word, index) => ({
      ...word,
      start: index > 4 ? word.start + 2 : word.start,
      end: index >= 4 ? word.end + 2 : word.end,
    }));
    const [range, ...others] = findRetakes(moved);
    expect(others).toEqual([]);
    expect((range?.start ?? -1) / FLICKS_PER_SECOND).toBeCloseTo(0.4, 1);
    expect((range?.end ?? 0) / FLICKS_PER_SECOND).toBeCloseTo(moved[5]?.start ?? 0, 1);
  });
});

describe('no toca lo que está bien', () => {
  test.each([
    ['énfasis', 'Está muy, muy bueno. De verdad, muy muy muy bueno.'],
    ['una frase corta repetida', 'Esto es muy importante. [0.8] Esto es muy importante. Apúntalo.'],
    [
      'una lista en paralelo',
      'Primero abre la tapa y limpia el filtro, [0.5] segundo abre la tapa y cambia la bolsa, [0.5] tercero abre la tapa y sécala.',
    ],
    [
      'la misma forma con otro final',
      'Puedes comprar pan en el súper, [0.6] puedes comprar pan en la panadería, [0.6] puedes comprar pan en internet.',
    ],
    [
      'comparaciones',
      'Si quieres perder peso, camina. [0.7] Si quieres perder peso rápido, corre. [0.7] Si quieres ganar fuerza, levanta pesas.',
    ],
    [
      'días y números distintos',
      'El lunes entrenas pierna durante una hora. [0.8] El martes entrenas pierna durante una hora. [0.8] Son sesenta euros al mes por persona. [0.8] Son setenta euros al mes por persona.',
    ],
    [
      'lo contrario',
      'Los niños pueden jugar en este parque por la tarde. [0.8] Las niñas pueden jugar en este parque por la tarde. [0.8] Tú sí puedes comer esto todos los días. [0.8] Tú no puedes comer esto todos los días.',
    ],
    [
      'una o dos palabras',
      'Y luego [0.8] y luego lo metes al horno. Yo creo... [1] yo creo que sí.',
    ],
    [
      'un estribillo más adelante',
      'No te rindas nunca en la cocina. Ayer se me quemó la salsa y volví a empezar desde cero con calma. No te rindas nunca en la cocina.',
    ],
    [
      '«otra vez» dentro de la frase',
      'Cuando te caigas, te levantas otra vez. [0.8] Cuando te caigas, te levantas más fuerte.',
    ],
    [
      '«espera» como parte de la receta',
      'Echa la sal y remueve. Espera dos minutos. [0.8] Echa la sal y el aceite que quedaba.',
    ],
    [
      'una transcripción sin puntos',
      'si tienes poco tiempo haz sentadillas [0.8] si tienes poco tiempo haz flexiones [0.8] si tienes poco tiempo haz plancha ' +
        'y así cada día un poco más hasta que el cuerpo se acostumbre y puedas subir el peso sin hacerte daño en la espalda ni en las rodillas',
    ],
  ])('%s', (_, script) => {
    expect(keep(script)).toBe(plain(script));
  });

  test('sin palabras no hay nada que quitar', () => {
    expect(findRetakes([])).toEqual([]);
  });
});
