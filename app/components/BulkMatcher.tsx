// LOC guideline: ~300 lines. OK to exceed when splitting would hurt cohesion.
"use client";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import Fuse from "fuse.js";
import type { Ingredient } from "../actions";
import { getAllIngredients } from "../actions";
import MatchRow, { type MatchedRow } from "./MatchRow";

interface DuplicateInfo {
  names: string[];
  indexSet: Set<number>;
}

interface Props {
  ingredients: Ingredient[];
  cart: Set<number>;
  onToggleCart: (id: number) => void;
  onBatchAdd: (ids: number[]) => void;
  onClose: () => void;
}

export default function BulkMatcher({
  ingredients,
  cart,
  onToggleCart,
  onBatchAdd,
  onClose,
}: Props) {
  const [localIngredients, setLocalIngredients] = useState(ingredients);
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<MatchedRow[]>([]);
  const [parsed, setParsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const hasWork = rawText.trim().length > 0 || rows.length > 0;

  const requestClose = useCallback(() => {
    if (hasWork) {
      setShowConfirmClose(true);
    } else {
      onClose();
    }
  }, [hasWork, onClose]);

  const fuse = useMemo(
    () =>
      new Fuse(localIngredients, {
        keys: [
          { name: "name", weight: 0.6 },
          { name: "originalName", weight: 0.4 },
        ],
        threshold: 0.4,
        includeScore: true,
      }),
    [localIngredients]
  );

  const matchLines = useCallback(
    (lines: string[], previousRows: MatchedRow[]): MatchedRow[] => {
      const existingByRaw = new Map<string, MatchedRow[]>();
      for (const row of previousRows) {
        const key = row.raw.toLowerCase();
        const arr = existingByRaw.get(key);
        if (arr) arr.push(row);
        else existingByRaw.set(key, [row]);
      }

      return lines.map((line) => {
        const key = line.toLowerCase();
        const existing = existingByRaw.get(key);
        if (existing && existing.length > 0) {
          return existing.shift()!;
        }
        const results = fuse.search(line);
        const top = results[0];
        if (top && top.score !== undefined && top.score <= 0.6) {
          return { raw: line, match: top.item, score: top.score, added: false };
        }
        return { raw: line, match: null, score: 1, added: false };
      });
    },
    [fuse]
  );

  const handleMatch = useCallback(() => {
    const lines = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return;

    setRows((prev) => matchLines(lines, prev));
    setParsed(true);
  }, [rawText, matchLines]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const pasted = e.clipboardData.getData("text");
      const combined = rawText + pasted;
      setRawText(combined);

      setTimeout(() => {
        const lines = combined
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l.length > 0);

        if (lines.length > 0) {
          setRows((prev) => matchLines(lines, prev));
          setParsed(true);
        }
      }, 0);
    },
    [rawText, matchLines]
  );

  const updateRowMatch = (index: number, ingredient: Ingredient) => {
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], match: ingredient, score: 0 };
      return next;
    });
  };

  const handleToggleSingle = (index: number) => {
    const row = rows[index];
    if (!row.match) return;
    const currentlyInCart = cart.has(row.match.id) || row.added;
    onToggleCart(row.match.id);
    setRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], added: !currentlyInCart };
      return next;
    });
  };

  const handleAddAll = () => {
    const ids = rows
      .filter((r) => r.match && !r.added && !cart.has(r.match.id))
      .map((r) => r.match!.id);
    if (ids.length > 0) {
      onBatchAdd(ids);
      setRows((prev) =>
        prev.map((r) =>
          r.match && ids.includes(r.match.id) ? { ...r, added: true } : r
        )
      );
    }
  };

  const handleReset = () => {
    setRawText("");
    setRows([]);
    setParsed(false);
    textareaRef.current?.focus();
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const fresh = await getAllIngredients();
      setLocalIngredients(fresh);

      if (rows.length > 0) {
        const newFuse = new Fuse(fresh, {
          keys: [
            { name: "name", weight: 0.6 },
            { name: "originalName", weight: 0.4 },
          ],
          threshold: 0.4,
          includeScore: true,
        });

        setRows((prev) =>
          prev.map((row) => {
            if (row.match !== null) return row;
            const results = newFuse.search(row.raw);
            const top = results[0];
            if (top && top.score !== undefined && top.score <= 0.6) {
              return { ...row, match: top.item, score: top.score };
            }
            return row;
          })
        );
      }
    } finally {
      setRefreshing(false);
    }
  }, [rows]);

  const matchedCount = rows.filter((r) => r.match !== null).length;
  const addableCount = rows.filter(
    (r) => r.match && !r.added && !cart.has(r.match.id)
  ).length;

  const duplicateInfo: DuplicateInfo = useMemo(() => {
    const idToIndices = new Map<number, number[]>();
    rows.forEach((row, i) => {
      if (!row.match) return;
      const existing = idToIndices.get(row.match.id);
      if (existing) existing.push(i);
      else idToIndices.set(row.match.id, [i]);
    });

    const names: string[] = [];
    const indexSet = new Set<number>();
    for (const [, indices] of idToIndices) {
      if (indices.length > 1) {
        const name = rows[indices[0]].match!.name;
        names.push(name);
        for (const idx of indices) indexSet.add(idx);
      }
    }
    return { names, indexSet };
  }, [rows]);

  useEffect(() => {
    if (!parsed) textareaRef.current?.focus();
  }, [parsed]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (showConfirmClose) onClose();
          else requestClose();
        }
      }}
    >
      <div className="relative bg-white rounded-lg shadow-2xl w-full max-w-4xl mx-4 my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/10">
          <div>
            <h2 className="text-base font-semibold">Bulk Match</h2>
            <p className="text-xs text-black/40 mt-0.5">
              Paste a list of ingredients to match against your database
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              title="Refresh ingredients from database"
              className="text-black/30 hover:text-black transition-colors cursor-pointer p-1.5 rounded-md hover:bg-black/[0.04]"
            >
              <svg className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
            <button
              onClick={requestClose}
              className="text-black/30 hover:text-black transition-colors cursor-pointer p-1"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Paste area */}
        <div className="px-5 py-4 border-b border-black/10">
          <textarea
            ref={textareaRef}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            onPaste={handlePaste}
            placeholder={"Paste your ingredient list here (one per line):\n\nYellow onion\nRoma tomatoes\nFresh ginger\nCilantro\n..."}
            rows={parsed ? 3 : 8}
            className="w-full px-3 py-3 text-sm border border-black/15 rounded-lg bg-white text-black placeholder:text-black/20 focus:outline-none focus:border-black/40 transition-all resize-y font-mono"
          />
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={handleMatch}
              disabled={rawText.trim().length === 0}
              className="px-4 py-2 text-sm bg-black text-white rounded-md hover:bg-black/80 transition-colors cursor-pointer disabled:opacity-30"
            >
              Match
            </button>
            {parsed && (
              <button
                onClick={handleReset}
                className="px-4 py-2 text-sm border border-black/15 rounded-md hover:border-black/40 transition-colors cursor-pointer text-black/50"
              >
                Reset
              </button>
            )}
            {parsed && (
              <span className="text-xs text-black/40 ml-auto">
                {matchedCount} of {rows.length} matched
              </span>
            )}
          </div>
        </div>

        {/* Duplicate warning */}
        {parsed && duplicateInfo.names.length > 0 && (
          <div className="mx-5 mt-4 mb-1 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-3">
            <svg className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
            <div>
              <p className="text-sm font-medium text-amber-800">
                {duplicateInfo.names.length} duplicate{duplicateInfo.names.length > 1 ? "s" : ""} found
              </p>
              <p className="text-xs text-amber-600 mt-0.5">
                <span className="font-medium">{duplicateInfo.names.join(", ")}</span>
                {" "}&mdash; these appear multiple times. Only one of each will be added. Remove duplicates from your list above and re-match.
              </p>
            </div>
          </div>
        )}

        {/* Results table */}
        {parsed && rows.length > 0 && (
          <>
            <div className="px-5 pb-3 overflow-x-auto max-h-[60vh] overflow-y-auto">
              <table className="w-full border-collapse border border-black/15">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gray-50">
                    <th className="border border-black/15 px-3 py-2.5 text-left text-[11px] font-medium text-black/50 uppercase tracking-wider w-10">
                      #
                    </th>
                    <th className="border border-black/15 px-3 py-2.5 text-left text-[11px] font-medium text-black/50 uppercase tracking-wider">
                      Pasted Item
                    </th>
                    <th className="border border-black/15 px-3 py-2.5 text-left text-[11px] font-medium text-black/50 uppercase tracking-wider">
                      Matched Ingredient
                    </th>
                    <th className="border border-black/15 px-3 py-2.5 text-center text-[11px] font-medium text-black/50 uppercase tracking-wider w-20">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <MatchRow
                      key={i}
                      index={i}
                      row={row}
                      ingredients={localIngredients}
                      cart={cart}
                      isDuplicate={duplicateInfo.indexSet.has(i)}
                      onUpdateMatch={updateRowMatch}
                      onToggle={handleToggleSingle}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-4 border-t border-black/10 bg-black/[0.02]">
              <span className="text-xs text-black/40">
                {rows.filter((r) => r.added || (r.match && cart.has(r.match.id))).length} of{" "}
                {rows.length} added to list
              </span>
              <button
                onClick={handleAddAll}
                disabled={addableCount === 0}
                className="px-4 py-2 text-sm bg-black text-white rounded-md hover:bg-black/80 transition-colors cursor-pointer disabled:opacity-30"
              >
                {addableCount > 0
                  ? `Add All Matched (${addableCount})`
                  : "All matched items added"}
              </button>
            </div>
          </>
        )}

        {showConfirmClose && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/30 rounded-lg">
            <div className="bg-white rounded-lg shadow-xl px-6 py-5 max-w-xs w-full mx-4 text-center">
              <p className="text-sm text-black/80 mb-4">
                You have unsaved work. Close anyway?
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => setShowConfirmClose(false)}
                  className="px-4 py-2 text-sm border border-black/15 rounded-md hover:border-black/40 transition-colors cursor-pointer text-black/50"
                >
                  Go Back
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
