import assert from "node:assert/strict";
import { test } from "node:test";
import { makeQuestions, publicAttempt, evaluate, type AttemptData } from "./questions.ts";

test("exam covers every flag and capital exactly once with four distinct options", () => {
  const questions = makeQuestions(max => max - 1);
  assert.equal(questions.length, 24);
  assert.equal(new Set(questions.map(q => `${q.countryId}:${q.kind}`)).size, 24);
  assert.equal(new Set(questions.map(q => q.id)).size, 24);
  for (const q of questions) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options.map(o => o.label)).size, 4);
    assert.equal(q.options.filter(o => o.id === q.correctOptionId).length, 1);
    if (q.kind === "flag") assert.match(q.image.src, /\/[a-f0-9]{24}\.svg$/);
  }
  const bolivia = questions.find(q => q.countryId === 'bo' && q.kind === 'capital')!;
  assert.equal(bolivia.prompt, '¿Cuál es la capital de Bolivia según su Constitución?');
  assert.ok(!bolivia.options.some(o => o.label === 'La Paz'));
});

test("only a completed exam discloses correction; practice reveals only answered questions", () => {
  const questions = makeQuestions();
  const answers = Object.fromEntries(questions.map(q=>[q.id,q.correctOptionId]));
  const row: AttemptData = { id:'test', mode:'exam', status:'active', content_version:'v1',version:1,questions,answers,score:null };
  const active = publicAttempt(row);
  assert.equal(active.score,null);
  assert.ok(active.questions.every(q=>!('feedback' in q) && !('countryId' in q) && !('correctOptionId' in q) && !('explanation' in q)));
  assert.equal(evaluate(questions, answers),24);
  const wrong = {...answers,[questions[0].id]:questions[0].options.find(o=>o.id!==questions[0].correctOptionId)!.id};
  assert.equal(evaluate(questions,wrong),23);
  assert.equal(publicAttempt({...row,status:'completed',score:23}).passed,false);
  const finished=publicAttempt({...row,status:'completed',score:24});
  assert.equal(finished.passed,true);
  assert.ok(finished.questions.every(q=>q.feedback?.correct));
  const practice=publicAttempt({...row,mode:'practice',answers:{[questions[0].id]:wrong[questions[0].id]}});
  assert.equal(practice.questions[0].feedback?.correct,false);
  assert.ok(practice.questions.slice(1).every(q=>!q.feedback));
});
