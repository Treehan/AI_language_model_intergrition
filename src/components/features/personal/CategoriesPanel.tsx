"use client";

/**
 * 分類管理：支出與收入分類的新增、改名、刪除（純顯示元件）
 */
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Category, CategoryType } from "@/types/personal";
import { MAX_CATEGORY_NAME_LENGTH } from "@/lib/personal/core";

export interface CategoriesPanelProps {
  categories: Category[];
  usage: Record<string, number>;
  onAdd: (input: { name: string; type: CategoryType }) => string | null;
  onRename: (categoryId: string, name: string) => string | null;
  onDelete: (categoryId: string) => string | null;
}

function CategoryRow({
  category,
  count,
  onRename,
  onDelete,
}: {
  category: Category;
  count: number;
  onRename: (name: string) => string | null;
  onDelete: () => string | null;
}) {
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(category.name);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <li className="py-2.5">
      {editing ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const result = onRename(name);
            setError(result);
            if (!result) setEditing(false);
          }}
        >
          <Input
            aria-label={`${category.name} 的新名稱`}
            value={name}
            maxLength={MAX_CATEGORY_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            className="h-8"
          />
          <Button type="submit" size="sm">儲存</Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setEditing(false);
              setName(category.name);
              setError(null);
            }}
          >
            取消
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm font-medium text-slate-800">{category.name}</span>
          <span className="text-xs text-slate-400">{count} 筆</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
            改名
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setError(onDelete())}>
            刪除
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}
    </li>
  );
}

function CategoryColumn({
  title,
  type,
  categories,
  usage,
  onAdd,
  onRename,
  onDelete,
}: CategoriesPanelProps & { title: string; type: CategoryType }) {
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const items = categories.filter((category) => category.type === type);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-950">{title}</h2>
      <ul className="mt-2 divide-y divide-slate-100">
        {items.map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            count={usage[category.id] ?? 0}
            onRename={(newName) => onRename(category.id, newName)}
            onDelete={() => onDelete(category.id)}
          />
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const result = onAdd({ name, type });
          setError(result);
          if (!result) setName("");
        }}
      >
        <Input
          aria-label={`新增${title}`}
          value={name}
          maxLength={MAX_CATEGORY_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          placeholder="新分類名稱"
        />
        <Button type="submit">新增</Button>
      </form>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}
    </section>
  );
}

export function CategoriesPanel(props: CategoriesPanelProps) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <CategoryColumn {...props} title="支出分類" type="expense" />
      <CategoryColumn {...props} title="收入分類" type="income" />
    </div>
  );
}
