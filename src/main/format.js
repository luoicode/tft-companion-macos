'use strict';

const SCALE_LABELS = {
  scaleap: 'SMPT',
  scalead: 'SMCK',
  scalearmor: 'Giáp',
  scalemr: 'KP',
  scalehealth: 'Máu',
  scaleas: 'TĐĐ',
  scalemana: 'Năng lượng',
  scalecrit: 'Chí mạng',
  scaledamage: 'ST',
  scalesv: 'Hút máu',
  scaleda: 'KĐST',
  scaledr: 'Giảm ST',
  scalerange: 'Tầm',
};

const TAG_CLASSES = {
  magicdamage: 'tt-magic',
  physicaldamage: 'tt-physical',
  truedamage: 'tt-true',
  scalehealth: 'tt-health',
  tftbonus: 'tt-bonus',
  tftkeyword: 'tt-keyword',
  tftstargazer: 'tt-keyword',
  rules: 'tt-rules',
  shield: 'tt-shield',
  tftitemrules: 'tt-rules',
};

function escapeHtml(s) {
  return String(s)
    .replace(/&(?!nbsp;|amp;|lt;|gt;|quot;|#\d+;)/g, '&amp;')
    .replace(/"/g, '&quot;');
}

function fmtNumber(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '?';
  const r = Math.round(n * 100) / 100;
  return String(r);
}

// Riot stores some variable names only as an FNV-1a hash of the lowercased name, e.g. "{5c26a433}".
function binHash(name) {
  let h = 0x811c9dc5;
  for (const b of Buffer.from(name.toLowerCase())) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return `{${h.toString(16).padStart(8, '0')}}`;
}

function lookupVar(vars, name) {
  if (!vars) return undefined;
  const key = name.toLowerCase();
  for (const k of Object.keys(vars)) {
    if (k.toLowerCase() === key) return vars[k];
  }
  return vars[binHash(name)];
}

function fuzzyVar(vars, name) {
  if (!vars || name.length < 4) return undefined;
  const key = name.toLowerCase();
  const keys = Object.keys(vars);
  const hit = keys.find((k) => k.toLowerCase().startsWith(key)) || keys.find((k) => k.toLowerCase().endsWith(key));
  return hit === undefined ? undefined : vars[hit];
}

function formatValue(value, multiplier) {
  if (Array.isArray(value)) {
    const stars = value.slice(1, 4).map((v) => fmtNumber(v * multiplier));
    if (stars.every((s) => s === stars[0])) return stars[0];
    return stars.join('/');
  }
  return fmtNumber(value * multiplier);
}

function substituteVars(text, vars) {
  return text.replace(/@@/g, '@ @').replace(/@([^@<>]+)@/g, (_, expr) => {
    const m = expr.match(/^([A-Za-z0-9_{}.]+)(?:\s*\*\s*([\d.]+))?$/);
    if (!m) return '';
    const name = m[1];
    if (name.includes('.') || name.startsWith('TFTUnitProperty')) return '';
    const mult = m[2] ? parseFloat(m[2]) : 1;
    let v = lookupVar(vars, name);
    if (v === undefined && /^Modified/i.test(name)) v = lookupVar(vars, name.replace(/^Modified/i, ''));
    if (v === undefined && /^Total/i.test(name)) v = lookupVar(vars, name.replace(/^Total/i, ''));
    if (v === undefined) v = fuzzyVar(vars, name.replace(/^(Modified|Total)/i, ''));
    if (v === undefined) return '?';
    return formatValue(v, mult);
  });
}

function sanitizeTags(text) {
  return text
    .replace(/\(NaN:[A-Za-z]+%\)/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?([A-Za-z0-9]+)[^>]*>/g, (full, tag) => {
      const cls = TAG_CLASSES[tag.toLowerCase()];
      if (!cls) return '';
      return full.startsWith('</') ? '</span>' : `<span class="${cls}">`;
    })
    .replace(/%i:([A-Za-z0-9_]+)%/g, (_, icon) => {
      const label = SCALE_LABELS[icon.toLowerCase()];
      return label ? `<span class="tt-scale">${label}</span>` : '';
    })
    .replace(/\n/g, '<br>');
}

function balanceSpans(html) {
  let open = 0;
  const out = html.replace(/<span[^>]*>|<\/span>/g, (tag) => {
    if (tag === '</span>') {
      if (open === 0) return '';
      open -= 1;
      return tag;
    }
    open += 1;
    return tag;
  });
  return out + '</span>'.repeat(open);
}

function formatDesc(desc, vars) {
  if (!desc) return '';
  const text = substituteVars(escapeHtml(desc), vars);
  return balanceSpans(sanitizeTags(text));
}

function formatTraitDesc(desc, effects) {
  if (!desc) return '';
  let text = escapeHtml(desc);
  const effectVars = (e) => ({ ...(e.variables || {}), MinUnits: e.minUnits, MaxUnits: e.maxUnits });

  if (/<expandRow>/i.test(text)) {
    text = text.replace(/<expandRow>([\s\S]*?)<\/expandRow>/gi, (_, row) =>
      effects.map((e) => `<row>${substituteVars(row, effectVars(e))}</row>`).join('<br>'),
    );
  } else {
    let i = 0;
    text = text.replace(/<row>([\s\S]*?)<\/row>/gi, (_, row) => {
      const e = effects[i] || effects[effects.length - 1];
      i += 1;
      return `<row>${e ? substituteVars(row, effectVars(e)) : row}</row>`;
    });
  }
  const baseVars = effects[0] ? effectVars(effects[0]) : {};
  return balanceSpans(sanitizeTags(substituteVars(text, baseVars)));
}

module.exports = { formatDesc, formatTraitDesc, substituteVars, fmtNumber, formatValue, binHash };
