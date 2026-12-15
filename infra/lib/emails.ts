/**
 * Os e-mails que o Cognito manda (M16): o convite, com a senha temporária, e o código para criar
 * uma senha nova. No estilo do site (cores e tom), em HTML simples, com tabelas e estilos na
 * linha, porque é o que os leitores de e-mail entendem. Sem imagens: muitos leitores as bloqueiam,
 * e a marca vai como texto.
 *
 * O Cognito troca `{username}` pelo e-mail da pessoa e `{####}` pela senha temporária ou pelo
 * código. Os dois e-mails saem do endereço padrão do Cognito (até 50 por dia), sem o SES.
 */

/** As cores do site (apps/web/src/estilos.css). */
const COR = {
  fundo: '#FAF8F5',
  tinta: '#221B3A',
  texto2: '#5E5872',
  laranja: '#FF5C34',
  laranjaSuave: '#FFF1EA',
  amarelo: '#FFC21A',
  amareloClaro: '#FFF4D6',
  borda: '#ECE8E4',
} as const;

const FONTE = "'Segoe UI', Helvetica, Arial, sans-serif";

/** O limite do Cognito para o corpo do e-mail (InviteMessageTemplate e VerificationMessageTemplate). */
export const LIMITE_DO_CORPO = 20_000;

export interface Email {
  assunto: string;
  corpo: string;
}

/** O botão para o site, quando ele está publicado (Amplify ou CloudFront). */
function botao(siteUrl: string, texto: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px"><tr><td style="border-radius:999px;background:${COR.laranja}"><a href="${siteUrl}" style="display:inline-block;padding:14px 28px;font-family:${FONTE};font-size:16px;font-weight:700;color:${COR.tinta};text-decoration:none;border-radius:999px">${texto} &rarr;</a></td></tr></table>`;
}

/** Uma linha "rótulo: valor" num quadro claro, para o e-mail e a senha temporária. */
function dado(rotulo: string, valor: string, destaque = false): string {
  const estilo = destaque
    ? `font-family:Consolas,'Courier New',monospace;font-size:20px;font-weight:700;letter-spacing:1px;color:${COR.tinta}`
    : `font-family:${FONTE};font-size:16px;font-weight:600;color:${COR.tinta}`;
  return `<tr><td style="padding:10px 18px"><div style="font-family:${FONTE};font-size:12px;text-transform:uppercase;letter-spacing:1px;color:${COR.texto2}">${rotulo}</div><div style="${estilo};word-break:break-all">${valor}</div></td></tr>`;
}

/** A moldura comum: o topo com a marca, o conteúdo num cartão e o rodapé. */
function moldura(previa: string, conteudo: string): string {
  return [
    `<div style="display:none;max-height:0;overflow:hidden">${previa}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.fundo};padding:24px 12px">`,
    '<tr><td align="center">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">',
    // A marca: o pino e o nome, no lugar do logo (sem imagem).
    `<tr><td style="padding:8px 4px 18px;font-family:${FONTE};font-size:20px;font-weight:800;color:${COR.tinta}"><span style="color:${COR.laranja}">&#128205;</span> Qual é o rolê?</td></tr>`,
    `<tr><td style="background:#FFFFFF;border:1px solid ${COR.borda};border-radius:20px;overflow:hidden">`,
    // Uma faixa no degradê da barra da cota (laranja para amarelo); quem não mostra degradê fica com o laranja.
    `<div style="height:8px;background:${COR.laranja};background-image:linear-gradient(90deg,${COR.laranja},${COR.amarelo})"></div>`,
    `<div style="padding:28px 28px 24px;font-family:${FONTE};font-size:16px;line-height:1.55;color:${COR.tinta}">`,
    conteudo,
    '</div></td></tr>',
    `<tr><td style="padding:18px 8px;font-family:${FONTE};font-size:12px;line-height:1.5;color:${COR.texto2};text-align:center">Qual é o rolê? · Do “não sei o que fazer” ao rolê decidido.<br>Acesso só por convite. Se você não esperava este e-mail, pode ignorar.</td></tr>`,
    '</table></td></tr></table>',
  ].join('');
}

/** O convite (RF-34): o e-mail, a senha temporária e o que fazer no primeiro acesso. */
export function emailDoConvite(siteUrl?: string): Email {
  const conteudo = [
    `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:${COR.tinta}">Bora achar seu rolê? 🎉</h1>`,
    '<p style="margin:0 0 16px">Você recebeu um convite para o <strong>Qual é o rolê?</strong>, o app que leva do “não sei o que fazer” ao rolê decidido, numa conversa.</p>',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.laranjaSuave};border-radius:14px">`,
    dado('Seu e-mail', '{username}'),
    dado('Senha temporária', '{####}', true),
    '</table>',
    siteUrl === undefined ? '' : botao(siteUrl, 'Entrar no app'),
    `<p style="margin:16px 0 0;font-size:14px;color:${COR.texto2}">No primeiro acesso, você cria a sua senha: pelo menos 12 caracteres, com letra maiúscula, minúscula, número e símbolo. A senha temporária vale por <strong>3 dias</strong>.</p>`,
  ].join('');
  return {
    assunto: 'Seu convite para o Qual é o rolê? 📍',
    corpo: moldura('Seu acesso chegou: entre com a senha temporária e crie a sua.', conteudo),
  };
}

/** O código para criar uma senha nova ("Esqueci a senha"); o Cognito usa o mesmo para verificar o e-mail. */
export function emailDoCodigo(siteUrl?: string): Email {
  const conteudo = [
    `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:${COR.tinta}">Seu código chegou</h1>`,
    '<p style="margin:0 0 16px">Use este código no app para continuar e criar a sua senha nova:</p>',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.amareloClaro};border-radius:14px">`,
    `<tr><td align="center" style="padding:18px;font-family:Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:${COR.tinta}">{####}</td></tr>`,
    '</table>',
    siteUrl === undefined ? '' : botao(siteUrl, 'Voltar ao app'),
    `<p style="margin:16px 0 0;font-size:14px;color:${COR.texto2}">Se você não pediu uma senha nova, ignore este e-mail: a sua senha continua a mesma.</p>`,
  ].join('');
  return {
    assunto: 'Seu código do Qual é o rolê?',
    corpo: moldura('Use o código para criar a sua senha nova.', conteudo),
  };
}
