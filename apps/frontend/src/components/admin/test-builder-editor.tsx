"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { questionsApi } from "../../api/questions";
import {
  MAX_QUESTIONS_PER_BLOCK, MAX_TEST_BLOCKS, MAX_TEST_DURATION_MINUTES, MIN_TEST_DURATION_MINUTES,
} from "../../config/limits";
import { adminText as common } from "../../content/admin-events";
import { questionText } from "../../content/questions";
import { testBuilderText as text } from "../../content/test-builder";
import { createBrowserUuid } from "../../lib/browser-uuid";
import { supportsGuestQuestions, testBuilderEditorDraftSchema, testDurationSchema, testTitleSchema, wordCloudQuestionSchema } from "../../schemas/test-builder";
import type { Question, QuestionDraft } from "../../types/questions";
import type { SavedTest, TestBlock, TestDraft } from "../../types/test-builder";
import { AdminIcon } from "./admin-icon";
import { questionListKey } from "./question-bank";
import { newQuestionDraft, QuestionEditor } from "./question-editor";
import { createQuestionForBlock, moveBlock, moveQuestion } from "./test-builder-state";
import { TestQuestionPicker } from "./test-question-picker";

type DragItem = { kind: "block"; id: string } | { kind: "question"; blockId: string; id: string };
type QuestionAddition =
  | { kind: "bank"; blockId: string }
  | { kind: "new"; blockId: string; question: QuestionDraft; error?: string };

function questionSummary(question: Question) {
  const parts = [questionText.types[question.type]];
  if (question.type === "rating") parts.push(text.scalePoints(question.scale));
  if (question.type === "yes_no" && question.allowExplanation) parts.push(text.explanation);
  if (question.type === "yes_no" && question.allowOther) parts.push(text.otherOption);
  return parts.join(" · ");
}

function ReorderButtons({ name, index, count, onMove }: {
  name: string; index: number; count: number; onMove(from: number, to: number): void;
}) {
  return <>
    <button className="btn-secondary admin-icon-button" type="button" title={text.moveUp(name)}
      aria-label={text.moveUp(name)} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
      <AdminIcon name="up" />
    </button>
    <button className="btn-secondary admin-icon-button" type="button" title={text.moveDown(name)}
      aria-label={text.moveDown(name)} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
      <AdminIcon name="down" />
    </button>
  </>;
}

export function TestBuilderEditor({ initial, save }: {
  initial: TestDraft; save(draft: TestDraft): Promise<SavedTest>;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(initial);
  const [addition, setAddition] = useState<QuestionAddition | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<"invalid" | "saved" | "error" | null>(null);
  const dragged = useRef<DragItem | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const addInFlight = useRef(false);
  const questionTrigger = useRef<HTMLButtonElement>(null);
  const questionPanel = useRef<HTMLElement>(null);
  const questionSubmit = useRef<HTMLButtonElement>(null);
  const focusAfterUpdate = useRef<(() => void) | null>(null);
  const prefix = useId();
  const titleError = feedback === "invalid" && !testTitleSchema.safeParse(draft.title).success;
  const durationError = feedback === "invalid" && !testDurationSchema.safeParse(draft.durationMinutes).success;
  const blocksError = feedback === "invalid" && (!draft.blocks.length || draft.blocks.some(({ questions }) => !questions.length));
  const blockCount = draft.blocks.length + Number(draft.showWordCloud);
  const blockAtLimit = blockCount >= MAX_TEST_BLOCKS;
  const wordCloudError = feedback === "invalid" && draft.showWordCloud && !wordCloudQuestionSchema.safeParse(draft.wordCloud).success;
  const guestError = draft.participationMode === "guest" && !supportsGuestQuestions(draft);
  const busy = pending || adding;

  useEffect(() => {
    const element = dialog.current;
    if (removing && element && !element.open) element.showModal();
  }, [removing]);

  useEffect(() => {
    if (busy || !focusAfterUpdate.current) return;
    const focus = focusAfterUpdate.current;
    focusAfterUpdate.current = null;
    focus();
  });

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

  function closeNewQuestion(blockId: string) {
    focusAfterUpdate.current = () => {
      const trigger = questionTrigger.current;
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else document.getElementById(`${prefix}-${blockId}`)?.focus();
    };
    setAddition(null);
  }

  async function submitQuestion() {
    if (addition?.kind !== "new" || pending || addInFlight.current) return;
    const current = addition;
    addInFlight.current = true;
    setAdding(true);
    setAddition({ ...current, error: undefined });

    try {
      const result = await createQuestionForBlock(draft, current.blockId, current.question, questionsApi.create);
      if (result.status === "created") {
        addQuestion(current.blockId, result.question);
        closeNewQuestion(current.blockId);
        void client.invalidateQueries({ queryKey: questionListKey });
      } else {
        focusAfterUpdate.current = () => questionPanel.current?.querySelector("textarea")?.focus();
        setAddition({ ...current, error: result.status === "invalid" ? questionText.invalid : text.questionLimit });
      }
    } catch {
      focusAfterUpdate.current = () => questionSubmit.current?.focus();
      setAddition({ ...current, error: text.questionSaveFailed });
    } finally {
      addInFlight.current = false;
      setAdding(false);
    }
  }

  function removeBlock(id: string) {
    change((current) => ({ ...current, blocks: current.blocks.filter((block) => block.id !== id) }));
    setAddition((current) => current?.blockId === id ? null : current);
  }

  function requestRemoval(block: TestBlock) {
    if (block.questions.length) setRemoving(block.id);
    else removeBlock(block.id);
  }

  function startDrag(event: DragEvent, item: DragItem) {
    if (busy || addInFlight.current) {
      event.preventDefault();
      return;
    }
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
    if (busy || addInFlight.current) return;
    const result = testBuilderEditorDraftSchema.safeParse(draft);
    if (!result.success) { setFeedback("invalid"); return; }
    setPending(true);
    setFeedback(null);
    try {
      const saved = await save(result.data);
      setDraft({ title: saved.title, durationMinutes: saved.durationMinutes, showWordCloud: saved.showWordCloud,
        wordCloud: saved.wordCloud, blocks: saved.blocks, participationMode: saved.participationMode });
      setFeedback("saved");
    } catch {
      setFeedback("error");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-editor test-builder-editor" method="post" noValidate onSubmit={(event) => void handleSave(event)}>
      <fieldset disabled={busy} className="admin-fieldset test-builder-fields">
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
        <label className="admin-check"><input type="checkbox" checked={draft.participationMode === "guest"}
          aria-describedby={guestError ? `${prefix}-guest-error` : undefined}
          onChange={(event) => {
            const participationMode = event.target.checked ? "guest" : "account";
            change((current) => ({ ...current, participationMode }));
          }} />{text.guestAccess}</label>
        {guestError && <p className="error" id={`${prefix}-guest-error`}>{text.guestQuestions}</p>}
        <div className="admin-heading"><h2>{text.blocks}</h2><p className="support">{text.count(blockCount, MAX_TEST_BLOCKS)}</p></div>
        {draft.blocks.map((block, index) => {
          const blockName = text.block(index + 1);
          const questionAtLimit = block.questions.length >= MAX_QUESTIONS_PER_BLOCK;
          const activeAddition = addition?.blockId === block.id ? addition : null;
          const picking = activeAddition?.kind === "bank";
          return (
            <section className="test-builder-block" key={block.id} aria-labelledby={`${prefix}-${block.id}`}
              onDragOver={(event) => { if (dragged.current?.kind === "block") event.preventDefault(); }}
              onDrop={(event) => dropBlock(event, block.id)}>
              <header className="admin-heading test-block-heading">
                <div><h3 id={`${prefix}-${block.id}`} tabIndex={-1}>{blockName}</h3>
                  <p className="support">{text.count(block.questions.length, MAX_QUESTIONS_PER_BLOCK)}</p></div>
                <div className="admin-actions">
                  <span className="admin-drag admin-icon-button" draggable={!busy} title={text.drag}
                    onDragStart={(event) => startDrag(event, { kind: "block", id: block.id })}
                    onDragEnd={() => { dragged.current = null; }}><AdminIcon name="grip" /></span>
                  <ReorderButtons name={blockName} index={index} count={draft.blocks.length}
                    onMove={(from, to) => change((current) => moveBlock(current, from, to))} />
                  <button className="btn-secondary btn-danger admin-icon-button" type="button" title={text.removeBlock}
                    aria-label={text.removeBlock} onClick={() => requestRemoval(block)}><AdminIcon name="trash" /></button>
                </div>
              </header>
              {block.questions.length ? <ol className="test-builder-list" role="list">
                {block.questions.map((question, questionIndex) => (
                  <li className="test-builder-question" role="listitem" key={question.id} onDragOver={(event) => {
                    if (dragged.current?.kind === "question" && dragged.current.blockId === block.id) event.preventDefault();
                  }} onDrop={(event) => dropQuestion(event, block, question.id)}>
                    <div><p>{question.text}</p><p className="support">{questionSummary(question)}</p></div>
                    <div className="admin-actions">
                      <span className="admin-drag admin-icon-button" draggable={!busy} title={text.drag}
                        onDragEnd={() => { dragged.current = null; }}
                        onDragStart={(event) => startDrag(event, { kind: "question", blockId: block.id, id: question.id })}>
                        <AdminIcon name="grip" />
                      </span>
                      <ReorderButtons name={question.text} index={questionIndex} count={block.questions.length}
                        onMove={(from, to) => change((current) => moveQuestion(current, block.id, from, to))} />
                      <button className="btn-secondary btn-danger admin-icon-button" type="button" title={text.removeQuestion(question.text)}
                        aria-label={text.removeQuestion(question.text)}
                        onClick={() => updateQuestions(block.id, (questions) => questions.filter(({ id }) => id !== question.id))}>
                        <AdminIcon name="remove" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol> : <p className={blocksError ? "error" : "support"}>{text.noQuestions}</p>}
              <div className="admin-actions">
                <button className="btn-secondary" type="button" aria-expanded={picking}
                  disabled={questionAtLimit && !picking}
                  onClick={() => setAddition(picking ? null : { kind: "bank", blockId: block.id })}>
                  {picking ? text.closePicker : text.pick}
                </button>
                <button className="btn-secondary" type="button" aria-expanded={activeAddition?.kind === "new"}
                  disabled={questionAtLimit}
                  onClick={(event) => {
                    questionTrigger.current = event.currentTarget;
                    if (activeAddition?.kind === "new") closeNewQuestion(block.id);
                    else setAddition({ kind: "new", blockId: block.id, question: newQuestionDraft() });
                  }}>
                  {text.newQuestion}
                </button>
                {questionAtLimit && <p className="support">{text.questionLimit}</p>}
              </div>
              {picking && <TestQuestionPicker selected={block.questions} atLimit={questionAtLimit}
                onSelect={(question) => addQuestion(block.id, question)} />}
              {activeAddition?.kind === "new" && (
                <section ref={questionPanel} className="test-question-picker" aria-label={text.newQuestion}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement) {
                      event.preventDefault();
                    }
                  }}>
                  <QuestionEditor draft={activeAddition.question}
                    onChange={(question) => setAddition({ ...activeAddition, question, error: undefined })} />
                  {activeAddition.error && <p role="alert" className="error">{activeAddition.error}</p>}
                  {adding && <p role="status">{text.addingQuestion}</p>}
                  <div className="admin-actions">
                    <button ref={questionSubmit} className="btn-secondary" type="button" disabled={questionAtLimit}
                      onClick={() => void submitQuestion()}>{text.addToBlock}</button>
                    <button className="btn-secondary btn-quiet" type="button" onClick={() => closeNewQuestion(block.id)}>{common.cancel}</button>
                  </div>
                </section>
              )}
            </section>
          );
        })}
        {blocksError && <p className="error">{text.blocksError}</p>}
        <div className="admin-actions">
          <button type="button" className="btn-secondary" disabled={blockAtLimit}
            onClick={() => {
              const block = { id: createBrowserUuid(), questions: [] };
              change((current) => current.blocks.length + Number(current.showWordCloud) < MAX_TEST_BLOCKS
                ? { ...current, blocks: [...current.blocks, block] } : current);
            }}>{text.addBlock}</button>
          {blockAtLimit && <p className="support">{text.blockLimit}</p>}
        </div>
        <label className="admin-check"><input type="checkbox" checked={draft.showWordCloud}
          disabled={!draft.showWordCloud && blockAtLimit}
          aria-describedby={!draft.showWordCloud && blockAtLimit ? `${prefix}-word-cloud-limit` : undefined}
          onChange={(event) => {
            const showWordCloud = event.target.checked;
            change((current) => ({ ...current, showWordCloud, wordCloud: showWordCloud ? { prompt: "" } : undefined }));
          }} />{text.wordCloud}</label>
        {(!draft.showWordCloud && blockAtLimit || blockCount > MAX_TEST_BLOCKS) && (
          <p className="support" id={`${prefix}-word-cloud-limit`}>{text.wordCloudBlockLimit}</p>
        )}
        {draft.showWordCloud && <section className="test-builder-block" aria-labelledby={`${prefix}-word-cloud`}>
          <h3 id={`${prefix}-word-cloud`}>{text.wordCloudTitle}</h3>
          <label>{text.wordCloudPrompt}<input required value={draft.wordCloud?.prompt ?? ""} aria-invalid={wordCloudError}
            aria-describedby={wordCloudError ? `${prefix}-word-cloud-hint ${prefix}-word-cloud-error` : `${prefix}-word-cloud-hint`}
            onChange={(event) => {
              const prompt = event.target.value;
              change((current) => ({ ...current, wordCloud: { prompt } }));
            }} /></label>
          <p className="support" id={`${prefix}-word-cloud-hint`}>{text.wordCloudHint}</p>
          {wordCloudError && <p className="error" id={`${prefix}-word-cloud-error`}>{text.wordCloudPromptError}</p>}
        </section>}
        <div className="admin-actions test-builder-save"><button className="btn-primary">{pending ? common.saving : common.save}</button></div>
      </fieldset>
      {feedback === "invalid" && <p role="alert" className="error">{text.invalid}</p>}
      {feedback === "error" && <p role="alert" className="error">{text.saveFailed}</p>}
      {feedback === "saved" && <p role="status">{text.saved}</p>}
      <dialog ref={dialog} className="test-builder-dialog" aria-labelledby={`${prefix}-remove-block`} onClose={() => setRemoving(null)}>
        <p id={`${prefix}-remove-block`}>{removing && text.confirmBlock(text.block(draft.blocks.findIndex(({ id }) => id === removing) + 1))}</p>
        <div className="admin-actions">
          <button className="btn-secondary" type="button" autoFocus onClick={() => dialog.current?.close()}>{common.cancel}</button>
          <button className="btn-secondary btn-danger" type="button" onClick={() => {
            if (removing) removeBlock(removing);
            dialog.current?.close();
          }}>{text.confirm}</button>
        </div>
      </dialog>
    </form>
  );
}
