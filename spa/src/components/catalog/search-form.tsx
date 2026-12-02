import { cn } from "@pryntkit/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useDeferredValue, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "@/lib/api";

interface Suggestion {
  slug: string;
  title: string;
  category: string;
}

/**
 * Search box with a suggestions listbox. Results live at /templates?q=…
 */
export function SearchForm({
  defaultValue,
  size = "default",
  className,
}: {
  defaultValue?: string;
  size?: "default" | "lg";
  className?: string;
}) {
  const navigate = useNavigate();
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = useDeferredValue(value.trim());

  const { data } = useQuery({
    queryKey: ["suggestions", term],
    queryFn: () => apiFetch<{ data: Suggestion[] }>(`/templates/suggestions?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    staleTime: 60_000,
  });
  const suggestions = term.length >= 2 ? (data?.data ?? []) : [];
  const showList = open && suggestions.length > 0;

  return (
    <form
      action="/templates"
      method="get"
      role="search"
      className={cn("relative w-full", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && suggestions[active]) {
          navigate(`/templates/${suggestions[active].slug}`);
          setOpen(false);
        } else {
          navigate(value.trim() ? `/templates?q=${encodeURIComponent(value.trim())}` : "/templates");
        }
      }}
    >
      <label htmlFor={`${id}-input`} className="sr-only">
        Search templates
      </label>
      <Search
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground",
          size === "lg" ? "left-4 size-5" : "left-4 size-4",
        )}
        aria-hidden
      />
      <input
        id={`${id}-input`}
        name="q"
        type="search"
        value={value}
        maxLength={100}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        placeholder={size === "lg" ? "Search posters, invitations, certificates…" : "Search templates"}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={cn(
          "w-full rounded-full border bg-white text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-primary/40 focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/20",
          size === "lg" ? "h-14 pr-32 pl-12 text-base" : "h-11 pr-4 pl-10 text-sm",
        )}
      />
      {size === "lg" && (
        <button
          type="submit"
          className="absolute top-1/2 right-2 h-10 -translate-y-1/2 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Search
        </button>
      )}
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border bg-popover py-2 shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li
              key={s.slug}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                navigate(`/templates/${s.slug}`);
                setOpen(false);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer justify-between gap-4 px-4 py-2 text-sm", i === active && "bg-secondary")}
            >
              <span className="truncate">{s.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{s.category}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
