/* BR Code do Pix (Banco Central): monta e lê o "copia e cola". Roda só no navegador, sem rede.
   Referência: Manual do BR Code (EMV QRCPS-MPM) e Manual de Padrões para Iniciação do Pix. */
(function (root) {
  'use strict';

  const GUI = 'br.gov.bcb.pix';

  // CRC16/CCITT-FALSE (polinômio 0x1021, valor inicial 0xFFFF), como exige o campo 63.
  const crc16 = (text) => {
    let crc = 0xFFFF;
    for (let i = 0; i < text.length; i += 1) {
      crc ^= (text.charCodeAt(i) & 0xFF) << 8;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  };

  // Tira acentos e tudo que não é ASCII imprimível (o BR Code só aceita esse conjunto nos nossos campos).
  const plain = (value) => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();

  const field = (id, value) => {
    if (value.length > 99) throw new Error(`campo ${id} maior que 99 caracteres`);
    return `${id}${String(value.length).padStart(2, '0')}${value}`;
  };

  // ---------- Validação das chaves ----------
  const cpfIsValid = (digits) => {
    if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
    const calc = (len) => {
      let sum = 0;
      for (let i = 0; i < len; i += 1) sum += Number(digits[i]) * (len + 1 - i);
      const rest = (sum * 10) % 11;
      return rest === 10 ? 0 : rest;
    };
    return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
  };

  // Valida os formatos numérico e alfanumérico (valor de cada caractere = código ASCII - 48).
  const cnpjIsValid = (value) => {
    if (!/^[0-9A-Z]{12}\d{2}$/.test(value) || /^(\d)\1{13}$/.test(value)) return false;
    const digit = (base) => {
      let weight = 2;
      let sum = 0;
      for (let i = base.length - 1; i >= 0; i -= 1) {
        sum += (base.charCodeAt(i) - 48) * weight;
        weight = weight === 9 ? 2 : weight + 1;
      }
      const rest = sum % 11;
      return rest < 2 ? 0 : 11 - rest;
    };
    const d1 = digit(value.slice(0, 12));
    const d2 = digit(value.slice(0, 12) + d1);
    return value.slice(12) === `${d1}${d2}`;
  };

  const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  // Devolve { ok, key } com a chave no formato usado dentro do BR Code, ou { ok:false, error }.
  const normalizeKey = (type, raw) => {
    const text = String(raw || '').trim();
    if (!text) return { ok: false, error: 'Informe a chave Pix.' };
    if (type === 'cpf') {
      const digits = text.replace(/\D/g, '');
      return cpfIsValid(digits) ? { ok: true, key: digits } : { ok: false, error: 'CPF inválido. Confira os 11 dígitos.' };
    }
    if (type === 'cnpj') {
      const value = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
      return cnpjIsValid(value) ? { ok: true, key: value } : { ok: false, error: 'CNPJ inválido. Confira os 14 caracteres.' };
    }
    if (type === 'telefone') {
      let digits = text.replace(/[^\d]/g, '');
      if (text.trim().startsWith('+')) {
        if (!digits.startsWith('55')) return { ok: false, error: 'O telefone deve começar com +55.' };
        digits = digits.slice(2);
      } else if (digits.length > 11 && digits.startsWith('55')) {
        digits = digits.slice(2);
      }
      if (!/^[1-9]{2}9?\d{8}$/.test(digits) || (digits.length === 11 && digits[2] !== '9')) {
        return { ok: false, error: 'Telefone inválido. Use DDD + número, por exemplo (11) 91234-5678.' };
      }
      return { ok: true, key: `+55${digits}` };
    }
    if (type === 'email') {
      const email = text.toLowerCase();
      if (email.length > 77 || !EMAIL.test(email)) return { ok: false, error: 'E-mail inválido (até 77 caracteres, sem acentos).' };
      return { ok: true, key: email };
    }
    if (type === 'aleatoria') {
      const key = text.toLowerCase();
      return UUID.test(key) ? { ok: true, key } : { ok: false, error: 'Chave aleatória inválida. Ela tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.' };
    }
    return { ok: false, error: 'Tipo de chave desconhecido.' };
  };

  // Dá um palpite do tipo a partir do texto colado (usado só para sugerir o seletor).
  const guessKeyType = (raw) => {
    const text = String(raw || '').trim();
    if (!text) return '';
    if (UUID.test(text.toLowerCase())) return 'aleatoria';
    if (text.includes('@')) return 'email';
    if (text.startsWith('+')) return 'telefone';
    const digits = text.replace(/\D/g, '');
    if (/^[0-9A-Za-z./-]{14,18}$/.test(text) && normalizeKey('cnpj', text).ok) return 'cnpj';
    if (digits.length === 11 && normalizeKey('cpf', text).ok) return 'cpf';
    if (digits.length === 11 || digits.length === 10) return 'telefone';
    return '';
  };

  // ---------- Montagem ----------
  const formatAmount = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '';
    return number.toFixed(2);
  };

  // opts: { key (já normalizada), name, city, amount (número), description, txid }
  const build = (opts) => {
    const name = plain(opts.name).toUpperCase();
    const city = plain(opts.city).toUpperCase();
    if (!name) throw new Error('Informe o nome do recebedor.');
    if (!city) throw new Error('Informe a cidade do recebedor.');
    if (name.length > 25) throw new Error('O nome do recebedor aceita até 25 caracteres.');
    if (city.length > 15) throw new Error('A cidade aceita até 15 caracteres.');
    const description = plain(opts.description);
    const txid = String(opts.txid || '').replace(/[^A-Za-z0-9]/g, '');
    if (txid.length > 25) throw new Error('O identificador (txid) aceita até 25 letras e números.');
    const amount = formatAmount(opts.amount);
    if (opts.amount !== '' && opts.amount != null && !amount) throw new Error('O valor deve ser maior que zero.');
    if (amount.length > 13) throw new Error('Valor alto demais.');

    let account = field('00', GUI) + field('01', opts.key);
    if (description) account += field('02', description);
    if (account.length > 99) {
      throw new Error('A chave e a descrição ultrapassam o limite do Pix. Reduza a descrição.');
    }

    let payload = field('00', '01') + field('26', account) + field('52', '0000') + field('53', '986');
    if (amount) payload += field('54', amount);
    payload += field('58', 'BR') + field('59', name) + field('60', city);
    payload += field('62', field('05', txid || '***'));
    payload += '6304';
    return payload + crc16(payload);
  };

  // ---------- Leitura ----------
  // Lê uma sequência de campos TLV; devolve null se algum tamanho não bater.
  const parseTlv = (text) => {
    const out = [];
    let pos = 0;
    while (pos < text.length) {
      if (pos + 4 > text.length) return null;
      const id = text.slice(pos, pos + 2);
      const lenText = text.slice(pos + 2, pos + 4);
      if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenText)) return null;
      const len = Number(lenText);
      if (pos + 4 + len > text.length) return null;
      out.push({ id, value: text.slice(pos + 4, pos + 4 + len) });
      pos += 4 + len;
    }
    return out;
  };

  const pick = (list, id) => (list.find((item) => item.id === id) || {}).value;

  const parse = (raw) => {
    const code = String(raw || '').replace(/[\r\n\t]+/g, '').trim();
    if (!code) return { ok: false, error: 'Cole o código Pix (copia e cola).' };
    if (!/^[\x20-\x7E]+$/.test(code)) return { ok: false, error: 'O código tem caracteres inválidos.' };
    if (!code.startsWith('000201')) return { ok: false, error: 'Isto não parece um código Pix: ele deveria começar com 000201.' };
    const crcAt = code.lastIndexOf('6304');
    const crcGiven = crcAt >= 0 ? code.slice(crcAt + 4) : '';
    if (crcAt < 0 || !/^[0-9A-Fa-f]{4}$/.test(crcGiven)) {
      return { ok: false, error: 'O código está incompleto: faltam os 4 caracteres de verificação (CRC) no final.' };
    }
    const crcExpected = crc16(code.slice(0, crcAt + 4));
    const crcOk = crcExpected === crcGiven.toUpperCase();
    const fields = parseTlv(code);
    if (!fields) return { ok: false, error: 'O código está corrompido ou cortado: os tamanhos dos campos não batem.', crcOk };

    const account = (fields.filter((f) => f.id >= '26' && f.id <= '51').map((f) => ({ id: f.id, list: parseTlv(f.value) || [] })))
      .find((a) => String(pick(a.list, '00') || '').toLowerCase() === GUI);
    const extra = parseTlv(pick(fields, '62') || '') || [];
    const amount = pick(fields, '54');
    const result = {
      ok: true,
      crcOk,
      crcExpected,
      crcGiven: crcGiven.toUpperCase(),
      isPix: Boolean(account),
      dynamic: Boolean(account && pick(account.list, '25')),
      key: account ? pick(account.list, '01') || '' : '',
      url: account ? pick(account.list, '25') || '' : '',
      description: account ? pick(account.list, '02') || '' : '',
      name: pick(fields, '59') || '',
      city: pick(fields, '60') || '',
      amount: amount && /^\d+(\.\d{1,2})?$/.test(amount) ? Number(amount) : null,
      txid: pick(extra, '05') || '',
      currency: pick(fields, '53') || '',
      country: pick(fields, '58') || '',
      reusable: pick(fields, '01') === '11',
    };
    return result;
  };

  const api = { GUI, crc16, plain, normalizeKey, guessKeyType, cpfIsValid, cnpjIsValid, build, parse };
  root.PixBR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
