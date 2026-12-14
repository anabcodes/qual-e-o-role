import { NOME_DA_CIDADE } from '../regiao.js';
import { IconeAlerta } from './Icones.js';

/**
 * A posição está fora das cidades cobertas (RF-17). Um aviso que não bloqueia (M3): a pessoa vê
 * onde está, o chat continua aberto e o "Mudar" leva a um ponto dentro da cobertura.
 */
export function AvisoForaDaRegiao({ cidade }: { cidade?: string | undefined }) {
  return (
    <div role="status" className="aviso">
      <IconeAlerta tamanho={18} espessura={2.2} />
      <span>
        O app ainda não cobre {cidade ?? 'a sua região'}. Por enquanto, só {NOME_DA_CIDADE}. Toque
        em Mudar para escolher um ponto lá.
      </span>
    </div>
  );
}
