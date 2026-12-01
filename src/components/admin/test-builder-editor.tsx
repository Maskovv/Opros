"use client";

import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, MAX_TEST_DURATION_MINUTES, MIN_TEST_DURATION_MINUTES,
} from "../../config/limits";
import { adminText as common } from "../../content/admin-events";
import { questionText } from "../../content/questions";
import { testBuilderText as text } from "../../content/test-builder";
import { testDraftSchema, testDurationSchema, testTitleSchema } from "../../schemas/test-builder";
import type { Question } from "../../types/questions";
import type { SavedTest, TestBlock, TestDraft } from "../../types/test-builder";
import { AdminIcon } from "./admin-icon";
import { moveBlock, moveQuestion } from "./test-builder-state";
import { TestQuestionPicker } from "./test-question-picker";

type DragItem = { kind: "block"; id: string } | { kind: "question"; blockId: string; id: string };

function ReorderButtons({ name, index, count, onMove }: {
  name: string; index: number; count: number; onMove(from: number, to: number): void;
}) {
  return <>
    <button className="secondary admin-icon-button" type="button" title={text.moveUp(name)}
      aria-label={text.moveUp(name)} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
      <AdminIcon name="up" />
    </button>
    <button className="secondary admin-icon-button" type="button" title={text.moveDown(name)}
      aria-label={text.moveDown(name)} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
      <AdminIcon name="down" />
    </button>
  </>;
}

export function TestBuilderEditor({ initial, save }: {
  initial: TestDraft; save(draft: TestDraft): Promise<SavedTest>;
}) {
  const [draft, setDraft] = useState(initial);
  const [picker, setPicker] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<"invalid" | "saved" | "error" | null>(null);
  const dragged = useRef<DragItem | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const prefix = useId();
  const titleError = feedback === "invalid" && !testTitleSchema.safeParse(draft.title).success;
  const durationError = feedback === "invalid" && !testDurationSchema.safeParse(draft.durationMinutes).success;
  const blocksError = feedback === "invalid" && (!draft.blocks.length || draft.blocks.some(({ questions }) => !questions.length));
  const blockAtLimit = draft.blocks.length >= MAX_TEST_BLOCKS;

  useEffect(() => {
    const element = dialog.current;
    if (removing && element && !element.open) element.showModal();
  }, [removing]);

  function change(update: (current: TestDraft) => TestDraft) {
    setDraft(update);
    setFeedback(null);
  }

  function updateQuestions(id: string, update: (questions: Question[]) => Question[]) {
    change((current) => ({
      ...current, blocks: current.blocks.map((block) => block.id === id ? { ...block, questions: update(block.questions) } : block),
    }));
  }

  function addQuestion(id: string, question: Question) {
    updateQuestions(id, (questions) => questions.length < MAX_QUESTIONS_PER_BLOCK && !questions.some((item) => item.id === question.id)
      ? [...questions, question] : questions);
  }

  function removeBlock(id: string) {
    change((current) => ({ ...current, blocks: current.blocks.filter((block) => block.id !== id) }));
    setPicker((current) => current === id ? null : current);
  }

  function requestRemoval(block: TestBlock) {
    if (block.questions.length) setRemoving(block.id);
    else removeBlock(block.id);
  }

  function startDrag(event: DragEvent, item: DragItem) {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = "move";
    // The drag stays within this editor and carries no question text.
    event.dataTransfer.setData("text/plain", item.id);
    dragged.current = item;
  }

  function dropBlock(event: DragEvent, toId: string) {
    const item = dragged.current;
    if (item?.kind !== "block") return;
    event.preventDefault();
    dragged.current = null;
    change((current) => moveBlock(current, current.blocks.findIndex(({ id }) => id === item.id),
      current.blocks.findIndex(({ id }) => id === toId)));
  }

  function dropQuestion(event: DragEvent, block: TestBlock, toId: string) {
    const item = dragged.current;
    if (item?.kind !== "question" || item.blockId !== block.id) return;
    event.stopPropagation();
    event.preventDefault();
    dragged.current = null;
    change((current) => {
      const currentBlock = current.blocks.find(({ id }) => id === block.id);
      if (!currentBlock) return current;
      return moveQuestion(current, block.id, currentBlock.questions.findIndex(({ id }) => id === item.id),
        currentBlock.questions.findIndex(({ id }) => id === toId));
    });
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const result = testDraftSchema.safeParse(draft);
    if (!result.success) { setFeedback("invalid"); return; }
    setPending(true);
    setFeedback(null);
    try {
      const saved = await save(result.data);
      setDraft({ title: saved.title, durationMinutes: saved.durationMinutes, showWordCloud: saved.showWordCloud, blocks: saved.blocks });
      setFeedback("saved");
    } catch {
      setFeedback("error");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-editor test-builder-editor" method="post" noValidate onSubmit={(event) => void handleSave(event)}>
      <fieldset disabled={pending} className="admin-fieldset test-builder-fields">
        <label>{text.title}<input required value={draft.title} aria-invalid={titleError}
          aria-describedby={titleError ? `${prefix}-title-error` : undefined}
          onChange={(event) => change((current) => ({ ...current, title: event.target.value }))} /></label>
        {titleError && <p className="error" id={`${prefix}-title-error`}>{text.titleError}</p>}
        <label>{text.duration}<input required type="number" min={MIN_TEST_DURATION_MINUTES} max={MAX_TEST_DURATION_MINUTES}
          value={Number.isNaN(draft.durationMinutes) ? "" : draft.durationMinutes} aria-invalid={durationError}
          aria-describedby={`${prefix}-duration-hint`}
          onChange={(event) => {
            const durationMinutes = event.target.valueAsNumber;
            change((current) => ({ ...current, durationMinutes }));
          }} /></label>
        <p id={`${prefix}-duration-hint`} className={durationError ? "error" : "support"}>
          {text.durationHint(MIN_TEST_DURATION_MINUTES, MAX_TEST_DURATION_MINUTES)}
        </p>
        <div className="admin-heading"><h2>{text.blocks}</h2><p className="support">{text.count(draft.blocks.length, MAX_TEST_BLOCKS)}</p></div>
        {draft.blocks.map((block, index) => {
          const blockName = text.block(index + 1);
          const questionAtLimit = block.questions.length >= MAX_QUESTIONS_PER_BLOCK;
          return (
            <section className="test-builder-block" key={block.id} aria-labelledby={`${prefix}-${block.id}`}
              onDragOver={(event) => { if (dragged.current?.kind === "block") event.preventDefault(); }}
              onDrop={(event) => dropBlock(event, block.id)}>
              <header className="admin-heading test-block-heading">
                <div><h3 id={`${prefix}-${block.id}`}>{blockName}</h3>
                  <p className="support">{text.count(block.questions.length, MAX_QUESTIONS_PER_BLOCK)}</p></div>
                <div className="admin-actions">
                  <span className="admin-drag admin-icon-button" draggable={!pending} title={text.drag}
                    onDragStart={(event) => startDrag(event, { kind: "block", id: block.id })}
                    onDragEnd={() => { dragged.current = null; }}><AdminIcon name="grip" /></span>
                  <ReorderButtons name={blockName} index={index} count={draft.blocks.length}
                    onMove={(from, to) => change((current) => moveBlock(current, from, to))} />
                  <button className="secondary admin-icon-button" type="button" title={text.removeBlock}
                    aria-label={text.removeBlock} onClick={() => requestRemoval(block)}><AdminIcon name="trash" /></button>
                </div>
              </header>
              {block.questions.length ? <ol className="test-builder-list">
                {block.questions.map((question, questionIndex) => (
                  <li className="test-builder-question" key={question.id} onDragOver={(event) => {
                    if (dragged.current?.kind === "question" && dragged.current.blockId === block.id) event.preventDefault();
                  }} onDrop={(event) => dropQuestion(event, block, question.id)}>
                    <div><p>{question.text}</p><p className="support">{questionText.types[question.type]}</p></div>
                    <div className="admin-actions">
                      <span className="admin-drag admin-icon-button" draggable={!pending} title={text.drag}
                        onDragEnd={() => { dragged.current = null; }}
                        onDragStart={(event) => startDrag(event, { kind: "question", blockId: block.id, id: question.id })}>
                        <AdminIcon name="grip" />
                      </span>
                      <ReorderButtons name={question.text} index={questionIndex} count={block.questions.length}
                        onMove={(from, to) => change((current) => moveQuestion(current, block.id, from, to))} />
                      <button className="secondary admin-icon-button" type="button" title={text.removeQuestion(question.text)}
                        aria-label={text.removeQuestion(question.text)}
                        onClick={() => updateQuestions(block.id, (questions) => questions.filter(({ id }) => id !== question.id))}>
                        <AdminIcon name="remove" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol> : <p className={blocksError ? "error" : "support"}>{text.noQuestions}</p>}
              <div className="admin-actions">
                <button className="secondary" type="button" aria-expanded={picker === block.id}
                  disabled={questionAtLimit && picker !== block.id}
                  onClick={() => setPicker((current) => current === block.id ? null : block.id)}>
                  {picker === block.id ? text.closePicker : text.pick}
                </button>
                {questionAtLimit && <p className="support">{text.questionLimit}</p>}
              </div>
              {picker === block.id && <TestQuestionPicker selected={block.questions} atLimit={questionAtLimit}
                onSelect={(question) => addQuestion(block.id, question)} />}
            </section>
          );
        })}
        {blocksError && <p className="error">{text.blocksError}</p>}
        <div className="admin-actions">
          <button type="button" className="secondary" disabled={blockAtLimit}
            onClick={() => {
              const block = { id: crypto.randomUUID(), questions: [] };
              change((current) => current.blocks.length < MAX_TEST_BLOCKS ? { ...current, blocks: [...current.blocks, block] } : current);
            }}>{text.addBlock}</button>
          {blockAtLimit && <p className="support">{text.blockLimit}</p>}
        </div>
        <label className="admin-check"><input type="checkbox" checked={draft.showWordCloud}
          onChange={(event) => change((current) => ({ ...current, showWordCloud: event.target.checked }))} />{text.wordCloud}</label>
        <div className="admin-actions"><button className="primary">{pending ? common.saving : common.save}</button></div>
      </fieldset>
      {feedback === "invalid" && <p role="alert" className="error">{text.invalid}</p>}
      {feedback === "error" && <p role="alert" className="error">{text.saveFailed}</p>}
      {feedback === "saved" && <p role="status">{text.saved}</p>}
      <dialog ref={dialog} className="test-builder-dialog" aria-labelledby={`${prefix}-remove-block`} onClose={() => setRemoving(null)}>
        <p id={`${prefix}-remove-block`}>{removing && text.confirmBlock(text.block(draft.blocks.findIndex(({ id }) => id === removing) + 1))}</p>
        <div className="admin-actions">
          <button className="secondary" type="button" autoFocus onClick={() => dialog.current?.close()}>{common.cancel}</button>
          <button className="secondary" type="button" onClick={() => {
            if (removing) removeBlock(removing);
            dialog.current?.close();
          }}>{text.confirm}</button>
        </div>
      </dialog>
    </form>
  );
}
