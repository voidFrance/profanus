// CNPJ — máscara e DV (numérico e alfanumérico da IN RFB 2.229/2024).
// Corre: node --test tests/cnpj.test.ts   (a partir de app/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCnpj, isValidCnpj, normalizeCnpj } from '../lib/cnpj.ts';

test('máscara progressiva', () => {
  assert.equal(formatCnpj('11'), '11');
  assert.equal(formatCnpj('112'), '11.2');
  assert.equal(formatCnpj('11222333'), '11.222.333');
  assert.equal(formatCnpj('112223330001'), '11.222.333/0001');
  assert.equal(formatCnpj('11222333000181'), '11.222.333/0001-81');
  assert.equal(formatCnpj('11.222.333/0001-8199'), '11.222.333/0001-81');
  assert.equal(formatCnpj('12abc34501de35'), '12.ABC.345/01DE-35');
});

test('normaliza pontuação e caixa', () => {
  assert.equal(normalizeCnpj(' 12.abc.345/01de-35 '), '12ABC34501DE35');
});

test('DV numérico', () => {
  assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  assert.equal(isValidCnpj('11.222.333/0001-82'), false);
  assert.equal(isValidCnpj('11.222.333/0001'), false);
});

test('DV alfanumérico (exemplo da Receita)', () => {
  assert.equal(isValidCnpj('12.ABC.345/01DE-35'), true);
  assert.equal(isValidCnpj('12.ABC.345/01DE-36'), false);
  assert.equal(isValidCnpj('12.ABC.345/01DE-3A'), false);
});

test('recusa sequência repetida', () => {
  assert.equal(isValidCnpj('00.000.000/0000-00'), false);
  assert.equal(isValidCnpj('11.111.111/1111-11'), false);
});
