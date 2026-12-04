import { readFileSync } from 'node:fs';

const schemas = JSON.parse(readFileSync(new URL('./fixtures/response-schema.json', import.meta.url), 'utf8')).$defs;
const variants = {
  redirected: { type: 'object', required: ['items', 'items_on_page', 'total', 'redirected'],
    properties: { items: { type: 'array' }, items_on_page: { type: 'integer' }, total: { type: 'integer' },
      next_url: { type: 'null' }, redirected: { type: 'boolean' } } },
  past_last_page: { type: 'object', required: ['items', 'items_on_page', 'last_page', 'past_last_page'],
    properties: { items: { type: 'array' }, items_on_page: { type: 'integer' }, last_page: { type: 'integer' },
      next_url: { type: 'null' }, text: { type: 'null' }, past_last_page: { type: 'boolean' } } },
};

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return Number.isInteger(value) ? 'integer' : typeof value;
}

function empty(value) {
  return value == null || typeof value === 'string' && !value.trim() ||
    Array.isArray(value) && !value.length || typeOf(value) === 'object' && !Object.keys(value).length;
}

// An empty list beside count 0 is the page's own empty state (inbox), not a field the site dropped.
const dropped = (object, key) => empty(object[key]) && !(Array.isArray(object[key]) && object.count === 0);

function acceptsType(schema, value) {
  return (schema.anyOf || [schema]).some(branch =>
    branch.type === typeOf(value) && (branch.maxProperties === undefined || Object.keys(value).length <= branch.maxProperties));
}

function validate(value, schema, path, warn) {
  const kind = typeOf(value);
  if (schema.anyOf) {
    const sample = kind === 'array' ? value[0] : value;
    const presentKeys = candidate => Object.keys((kind === 'array' ? candidate.items : candidate)?.properties || {})
      .filter(key => sample && Object.hasOwn(sample, key)).length;
    const alternatives = schema.anyOf.filter(candidate => candidate.type === kind)
      .sort((left, right) => presentKeys(right) - presentKeys(left));
    let firstFailure = path;
    for (const [index, alternative] of alternatives.entries()) {
      const warnings = [];
      const failure = validate(value, alternative, path, message => warnings.push(message));
      if (!failure) {
        warnings.forEach(warn);
        return null;
      }
      if (index === 0) firstFailure = failure;
    }
    return firstFailure;
  }
  if (kind !== schema.type) return path;
  if (kind === 'array' && schema.items) {
    for (const [index, item] of value.entries()) {
      const failure = validate(item, schema.items, path + '[' + index + ']', warn);
      if (failure) return failure;
    }
  }
  if (kind === 'object') {
    if (schema.maxProperties !== undefined && Object.keys(value).length > schema.maxProperties) return path;
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key) || value[key] == null) return path + '.' + key;
    }
    for (const [key, child] of Object.entries(schema.properties || {})) {
      const field = path + '.' + key;
      if (!schema.required?.includes(key) && (!Object.hasOwn(value, key) || dropped(value, key) || !acceptsType(child, value[key]))) {
        warn(field);
        continue;
      }
      const failure = validate(value[key], child, field, warn);
      if (failure) return failure;
    }
  }
  return null;
}

export function responseDrift(command, data, warn = () => {}) {
  const variant = command === 'buscar-ofertas' && data?.redirected ? 'redirected'
    : command === 'mis-candidaturas' && data?.past_last_page ? 'past_last_page' : null;
  const schema = variants[variant] || schemas[command];
  return schema ? validate(data, schema, 'data', warn) : 'data (no recorded schema)';
}
