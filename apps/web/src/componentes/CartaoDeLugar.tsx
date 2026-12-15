import { dadoComprado, distancia } from '../formatos.js';
import { verNoMaps } from '../maps.js';
import { useContextoMeusLugares } from '../meusLugares.js';
import type { Ficha, Foto, Guia, LugarDaResposta } from '../tipos.js';
import { Clima } from './Clima.js';
import { Creditos, linkSeguro } from './Creditos.js';
import { IconeEstrela, IconeMapa, IconeRelogio } from './Icones.js';

interface PropsDoCartao {
  lugar: LugarDaResposta;
  numero: number;
  selecionado: boolean;
  aoSelecionar: (id: string) => void;
  /** Preço pago por oferta neste lugar, vindo das compras da resposta. */
  precos: Partial<Record<'ficha' | 'guia' | 'clima', string>>;
  /** Vai chover: os lugares cobertos ganham o selo. */
  chuva: boolean;
}

function FotoComCredito({ foto, nome }: { foto: Foto; nome: string }) {
  const url = linkSeguro(foto.url);
  if (!url) return null;
  return (
    <figure className="foto">
      <img
        src={url}
        alt={`Foto de ${nome}`}
        width={foto.largura}
        height={foto.altura}
        loading="lazy"
      />
      <figcaption>
        Foto:{' '}
        <a href={linkSeguro(foto.pagina)} target="_blank" rel="noopener noreferrer">
          {foto.autor}
        </a>{' '}
        · {foto.licenca} · Wikimedia Commons
      </figcaption>
    </figure>
  );
}

/** O começo de uma seção do artigo: a primeira frase, com até 220 caracteres. */
export function primeiraFrase(texto: string, limite = 220): string {
  const frase = /^.+?[.!?](?=\s|$)/s.exec(texto.trim())?.[0] ?? texto.trim();
  return frase.length <= limite ? frase : `${frase.slice(0, limite).trimEnd()}…`;
}

function Cabecalho({ rotulo, preco, achou }: { rotulo: string; preco?: string; achou: boolean }) {
  return (
    <header className="comprado-cabecalho">
      <span className="rotulo">{rotulo}</span>
      <span className="comprado-preco">
        {achou ? (rotulo === 'Ficha' ? 'comprada' : 'comprado') : 'pago, sem informação'}
        {preco !== undefined && ` · ${preco}`}
      </span>
    </header>
  );
}

function SecaoDaFicha({ dado, nome, preco }: { dado: unknown; nome: string; preco?: string }) {
  const lido = dadoComprado<Ficha>(dado);
  if (!lido) return null;
  if (!lido.encontrado) {
    return (
      <section className="comprado" aria-label="Ficha">
        <Cabecalho rotulo="Ficha" achou={false} {...(preco !== undefined && { preco })} />
        <p>{lido.motivo}</p>
      </section>
    );
  }
  const ficha = lido.dados;
  const site = linkSeguro(ficha.site);
  return (
    <section className="comprado" aria-label="Ficha">
      <Cabecalho rotulo="Ficha" achou {...(preco !== undefined && { preco })} />
      {ficha.foto && <FotoComCredito foto={ficha.foto} nome={nome} />}
      {ficha.descricao !== undefined && <p>{ficha.descricao}</p>}
      {(ficha.desde !== undefined || ficha.patrimonio.length > 0 || ficha.tipos.length > 0) && (
        <dl className="ficha-dados">
          {ficha.tipos.length > 0 && (
            <div>
              <dt>O que é</dt>
              <dd>{ficha.tipos.join(', ')}</dd>
            </div>
          )}
          {ficha.desde !== undefined && (
            <div>
              <dt>Existe desde</dt>
              <dd>{ficha.desde}</dd>
            </div>
          )}
          {ficha.patrimonio.length > 0 && (
            <div>
              <dt>Patrimônio</dt>
              <dd>{ficha.patrimonio.join(', ')}</dd>
            </div>
          )}
        </dl>
      )}
      {site && (
        <a className="link-forte" href={site} target="_blank" rel="noopener noreferrer">
          Site oficial
        </a>
      )}
      <Creditos creditos={lido.creditos} em={lido.consultadoEm} />
    </section>
  );
}

function SecaoDoGuia({ dado, nome, preco }: { dado: unknown; nome: string; preco?: string }) {
  const lido = dadoComprado<Guia>(dado);
  if (!lido) return null;
  if (!lido.encontrado) {
    return (
      <section className="comprado" aria-label="Guia">
        <Cabecalho rotulo="Guia" achou={false} {...(preco !== undefined && { preco })} />
        <p>{lido.motivo}</p>
      </section>
    );
  }
  const guia = lido.dados;
  const artigo = linkSeguro(guia.artigo);
  return (
    <section className="comprado" aria-label="Guia">
      <Cabecalho rotulo="Guia" achou {...(preco !== undefined && { preco })} />
      <p>{guia.resumo}</p>
      {guia.secoes.length > 0 && (
        <ul className="guia-secoes">
          {guia.secoes.map((secao) => (
            <li key={secao.titulo}>
              <strong>{secao.titulo}:</strong> {primeiraFrase(secao.texto)}
            </li>
          ))}
        </ul>
      )}
      {guia.fotos.length > 0 && (
        <div className="guia-fotos">
          {guia.fotos.slice(0, 3).map((foto) => (
            <FotoComCredito key={foto.pagina} foto={foto} nome={nome} />
          ))}
        </div>
      )}
      {artigo && (
        <a className="link-forte" href={artigo} target="_blank" rel="noopener noreferrer">
          Ler o artigo na Wikipedia
        </a>
      )}
      <Creditos creditos={lido.creditos} em={lido.consultadoEm} />
    </section>
  );
}

/** "Salvar" em Meus lugares (M6). Tocar de novo tira da lista. */
function BotaoSalvar({ lugar }: { lugar: LugarDaResposta }) {
  const meus = useContextoMeusLugares();
  if (!meus) return null;
  const salvo = meus.salvos.has(lugar.id);
  return (
    <button
      type="button"
      className={salvo ? 'botao-secundario botao-pequeno salvo' : 'botao-secundario botao-pequeno'}
      aria-pressed={salvo}
      aria-label={salvo ? `${lugar.nome} está em Meus lugares` : `Salvar ${lugar.nome}`}
      disabled={meus.ocupados.has(lugar.id) || meus.lugares === undefined}
      onClick={() => void meus.alternar(lugar.id)}
    >
      <IconeEstrela tamanho={15} />
      {salvo ? 'Salvo' : 'Salvar'}
    </button>
  );
}

/** Depois de salvo, o lugar fica em "Quero ir" ou "Já fui" (M10): os dois botões trocam. */
function EstadoDoLugar({ lugar }: { lugar: LugarDaResposta }) {
  const meus = useContextoMeusLugares();
  const estado = meus?.estados.get(lugar.id);
  if (!meus || estado === undefined) return null;
  const ocupado = meus.ocupados.has(lugar.id);
  return (
    <div className="estado-do-lugar" role="group" aria-label={`Você já foi a ${lugar.nome}?`}>
      {(
        [
          ['quero_ir', 'Quero ir'],
          ['ja_fui', 'Já fui'],
        ] as const
      ).map(([valor, rotulo]) => (
        <button
          key={valor}
          type="button"
          aria-pressed={estado === valor}
          disabled={ocupado}
          onClick={() => {
            if (estado !== valor) void meus.marcar(lugar.id, valor);
          }}
        >
          {rotulo}
        </button>
      ))}
    </div>
  );
}

/** "Ver no Maps", pelo Maps URLs do Google (M4), o "Salvar" (M6) e o Quero ir ou Já fui (M10). */
export function LinksDoMaps({ lugar }: { lugar: LugarDaResposta }) {
  return (
    <div className="links-do-maps">
      <BotaoSalvar lugar={lugar} />
      <EstadoDoLugar lugar={lugar} />
      <a
        className="botao-secundario botao-pequeno"
        href={verNoMaps(lugar)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Ver ${lugar.nome} no Google Maps`}
      >
        <IconeMapa tamanho={15} />
        Ver no Maps
      </a>
    </div>
  );
}

/** Um lugar da resposta: dados grátis do arquivo da cidade e o que foi comprado dele. */
export function CartaoDeLugar({
  lugar,
  numero,
  selecionado,
  aoSelecionar,
  precos,
  chuva,
}: PropsDoCartao) {
  const fontes = lugar.fontes.map((f) => f.dataset).join(', ');
  const temCompra =
    lugar.ficha !== undefined || lugar.guia !== undefined || lugar.clima !== undefined;
  return (
    <article
      id={`lugar-${lugar.id}`}
      className={selecionado ? 'cartao cartao-ativo' : 'cartao'}
      aria-label={`${String(numero)}. ${lugar.nome}`}
    >
      <button
        type="button"
        className="cartao-topo"
        onClick={() => {
          aoSelecionar(lugar.id);
        }}
        aria-pressed={selecionado}
      >
        <span className={selecionado ? 'numero numero-ativo' : 'numero'}>{numero}</span>
        <span className="cartao-titulo">
          <span className="cartao-nome">{lugar.nome}</span>
          <span className="cartao-info">
            {lugar.nomeDoTipo} · {distancia(lugar.distanciaKm)} em linha reta
          </span>
        </span>
      </button>
      <div className="cartao-corpo">
        {lugar.endereco !== undefined && <p className="cartao-endereco">{lugar.endereco}</p>}
        <LinksDoMaps lugar={lugar} />
        <div className="selos">
          <span className="selo selo-horario">
            <IconeRelogio tamanho={13} espessura={2.4} />
            Confirme o horário
          </span>
          {chuva && !lugar.arLivre && <span className="selo selo-coberto">Coberto</span>}
        </div>
        <p className="fonte-do-lugar">
          Fonte do lugar: Overture Maps{fontes !== '' && ` (${fontes})`}
        </p>
      </div>
      {temCompra && (
        <div className="cartao-compras">
          <SecaoDoGuia
            dado={lugar.guia}
            nome={lugar.nome}
            {...(precos.guia !== undefined && { preco: precos.guia })}
          />
          <SecaoDaFicha
            dado={lugar.ficha}
            nome={lugar.nome}
            {...(precos.ficha !== undefined && { preco: precos.ficha })}
          />
          {lugar.clima !== undefined && (
            <Clima
              dado={lugar.clima}
              {...(precos.clima !== undefined && { valor: precos.clima })}
            />
          )}
        </div>
      )}
    </article>
  );
}
