import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCategories,normalizeHours,normalizeProfileValue,hasUsableProfileValue,areProfileValuesEquivalent} from './BusinessProfileNormalization.js';

test('category strings and arrays normalize to clean lists',()=>{
 assert.deepEqual(normalizeCategories(' Confectionery store '),['Confectionery store']);
 assert.deepEqual(normalizeCategories(['Bakery',' Bakery ','','Cafe']),['Bakery','Cafe']);
});
test('empty category observations are abstentions',()=>{
 assert.deepEqual(normalizeProfileValue('identity.categories',''),{valid:false,value:null});
 assert.deepEqual(normalizeProfileValue('identity.categories',[]),{valid:false,value:null});
 assert.equal(hasUsableProfileValue([]),false);
});
test('hours unwrap provenance envelopes and normalize day keys',()=>{
 assert.deepEqual(normalizeHours({Monday:{value:'09:00-18:00'},tuesday:'10:00-17:00',wednesday:{value:'[object Object]'}}),{monday:'09:00-18:00',tuesday:'10:00-17:00'});
});
test('malformed and empty hours are rejected',()=>{
 assert.equal(normalizeHours(null),null);
 assert.equal(normalizeHours({monday:{}}),null);
 assert.deepEqual(normalizeProfileValue('hours','[object Object]'),{valid:false,value:null});
});
test('structurally equal objects do not produce false conflicts',()=>{
 assert.equal(areProfileValuesEquivalent({monday:'09:00-17:00',tuesday:'closed'},{tuesday:'closed',monday:'09:00-17:00'}),true);
});
