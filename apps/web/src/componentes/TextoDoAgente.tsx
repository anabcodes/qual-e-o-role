import { Fragment } from 'react';

/**
 * O texto do agente, com `**negrito**` desenhado em negrito. Só o negrito: o resto aparece como
 * veio, como texto (o React escapa tudo; nada vira HTML).
 */
export function TextoDoAgente({ texto }: { texto: string }) {
  const partes = texto.split(/\*\*(.+?)\*\*/gs);
  return (
    <>
      {partes.map((parte, indice) =>
        // Com o grupo do split, as partes ímpares são o que estava entre os asteriscos.
        indice % 2 === 1 ? (
          <strong key={indice}>{parte}</strong>
        ) : (
          <Fragment key={indice}>{parte}</Fragment>
        ),
      )}
    </>
  );
}
