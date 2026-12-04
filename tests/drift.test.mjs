import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { responseDrift } from '../response-schema.mjs';

const fixture = file => JSON.parse(readFileSync(new URL('../fixtures/' + file, import.meta.url), 'utf8'));
const schemas = fixture('response-schema.json').$defs;
const samples = fixture('manifest.json').routes.filter(row => row.classification === 'read').flatMap(row => {
  const envelope = fixture(row.output);
  return envelope.ok ? [[row.command, envelope.data]] : [];
});

test('every successful shipped read passes the generated schema', () => {
  assert.ok(samples.length >= 60);
  for (const [command, data] of samples) assert.equal(responseDrift(command, data), null, command);
});

test('two independently recorded round-13 reads held out of schema inference have no drift errors', () => {
  // These captures are from the later recheck, with values scrubbed and their shapes preserved.
  const heldOut = JSON.parse(readFileSync(new URL('./fixtures/response-holdout.json', import.meta.url), 'utf8'));
  for (const [command, data] of Object.entries(heldOut)) assert.equal(responseDrift(command, data), null, command);
  assert.equal(Object.keys(heldOut).length, 2);
});

function* requiredFields(value, schema, path = []) {
  if (schema.anyOf) {
    const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
    const branch = schema.anyOf.find(node =>
      node.type === kind && (!node.items?.required || value.every(item => node.items.required.every(key => Object.hasOwn(item, key)))));
    if (branch) yield* requiredFields(value, branch, path);
  } else if (schema.type === 'object') {
    for (const key of schema.required || []) yield { parent: path, key, property: schema.properties[key] };
    for (const [key, child] of Object.entries(schema.properties || {})) {
      if (Object.hasOwn(value, key)) yield* requiredFields(value[key], child, [...path, key]);
    }
  } else if (schema.type === 'array' && schema.items) {
    for (const [index, item] of value.entries()) yield* requiredFields(item, schema.items, [...path, index]);
  }
}

test('missing, null and wrong-type required fields in at least 20 recorded reads are named exactly', () => {
  assert.ok(samples.length >= 20);
  let detected = 0;
  for (const [command, data] of samples) {
    for (const { parent, key, property } of requiredFields(data, schemas[command])) {
      const expected = 'data' + parent.map(part => typeof part === 'number' ? '[' + part + ']' : '.' + part).join('') + '.' + key;
      for (const mutate of [value => delete value[key], value => { value[key] = null; }, value => {
        const types = (property.anyOf || [property]).map(branch => branch.type);
        const candidates = { boolean: false, integer: -42, string: 'invalid', array: [], object: { mutated: true } };
        value[key] = Object.entries(candidates).find(([type]) => !types.includes(type))[1];
      }]) {
        const copy = structuredClone(data);
        const owner = parent.reduce((value, part) => value[part], copy);
        mutate(owner);
        assert.equal(responseDrift(command, copy), expected, command);
        detected++;
      }
    }
  }
  assert.ok(detected > 100);
  console.log('Detected ' + detected + '/' + detected + ' required-field mutations across ' + samples.length + ' recordings');
});

test('optional missing, null, empty and wrong types warn while additional keys are accepted', () => {
  const { data } = fixture('outputs/ver-oferta.json');
  for (const value of [undefined, null, '', [], {}, 7]) {
    if (value === undefined) delete data.company_url;
    else data.company_url = value;
    data.additional_metadata = { revision: 2 };
    const warnings = [];
    assert.equal(responseDrift('ver-oferta', data, field => warnings.push(field)), null);
    assert.ok(warnings.includes('data.company_url'), JSON.stringify(value));
    assert.ok(!warnings.includes('data.additional_metadata'));
  }
  data.reference = 7;
  assert.equal(responseDrift('ver-oferta', data), 'data.reference');
  delete data.reference;
  assert.equal(responseDrift('ver-oferta', data), 'data.reference');
});
