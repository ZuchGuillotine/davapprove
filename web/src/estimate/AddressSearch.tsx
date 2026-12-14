import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { LoaderCircle, MapPin, Search } from "lucide-react";
import type { Estimator, ParcelHit } from "../bidEngine";

/*
 * Address or parcel autocomplete over every supported county, using each county pack's own
 * fuzzy search (the same one the full report uses). Suggestions always require a choice.
 */
export default function AddressSearch({ estimator, onEdit, onSelect, label = "Property address or parcel number", placeholder = "Start typing an address, e.g. 1234 Main St", autoFocus = false, value = "" }: {
  estimator: Estimator | null;
  onEdit?: () => void;
  onSelect: (hit: ParcelHit) => void;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Text to show when a parcel was chosen elsewhere, for example from a shared link. */
  value?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(value);
  useEffect(() => { if (value) setQuery(value); }, [value]);
  const [hits, setHits] = useState<ParcelHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const version = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef("");

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (estimator && pending.current) search(pending.current);
  }, [estimator]);

  function search(value: string) {
    pending.current = !estimator && value.trim().length >= 3 ? value : "";
    const current = ++version.current;
    clearTimeout(timer.current);
    setActive(-1); setOpen(false); setHits([]); setMessage("");
    if (value.trim().length < 3 || !estimator) {
      setHits([]); setOpen(false); setBusy(false);
      setMessage(value.trim().length && !estimator ? "Loading county records…" : "");
      return;
    }
    setBusy(true);
    timer.current = setTimeout(async () => {
      try {
        const result = await estimator.search(value.trim());
        if (current !== version.current) return;
        setHits(result.hits);
        setOpen(true);
        const notes = [];
        if (!result.hits.length) notes.push("No parcel matched. Try the house number and street name, or a full parcel number.");
        if (result.truncated) notes.push("Showing the closest matches; add more of the street name if yours is missing.");
        if (result.failed.length) notes.push(`${result.failed.join(" and ")} could not be searched right now.`);
        setMessage(notes.join(" "));
      } catch (error) {
        if (current !== version.current) return;
        setHits([]); setOpen(false);
        setMessage(error instanceof Error ? error.message : "Parcel search is unavailable right now.");
      } finally {
        if (current === version.current) setBusy(false);
      }
    }, 350);
  }

  function choose(hit: ParcelHit) {
    ++version.current;
    clearTimeout(timer.current);
    setQuery(hit.label);
    setOpen(false); setHits([]); setMessage(""); setBusy(false);
    onSelect(hit);
  }

  function submitSearch() {
    input.current?.focus();
    if (busy) return;
    if (query.trim().length < 3) {
      setMessage("Enter at least three characters to search.");
    } else if (hits.length) {
      setOpen(true);
      setActive(0);
    } else search(query);
  }

  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && (!open || active < 0)) {
      event.preventDefault(); submitSearch(); return;
    }
    if (!open || !hits.length) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(i => (i + 1) % hits.length); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(i => (i <= 0 ? hits.length - 1 : i - 1)); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); choose(hits[active]); }
    else if (event.key === "Escape") setOpen(false);
  }

  const listId = `${id}-list`;
  return <div className="address-search">
    <label htmlFor={`${id}-input`} className="address-label">{label}</label>
    <div className="address-box">
      <MapPin size={21} aria-hidden="true" />
      <input
        id={`${id}-input`}
        ref={input}
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        onChange={event => { onEdit?.(); setQuery(event.target.value); search(event.target.value); }}
        onKeyDown={onKeyDown}
      />
      <button type="button" className="address-submit" aria-label="Search properties" aria-busy={busy} onClick={submitSearch}>
        {busy ? <LoaderCircle className="spin" size={19} aria-label="Searching" /> : <Search size={20} />}
      </button>
    </div>
    {open && hits.length > 0 && <ul id={listId} role="listbox" className="address-options" aria-label="Matching parcels">
      {hits.map((hit, index) => <li key={`${hit.county}:${hit.parcel_key}`} id={`${id}-option-${index}`} role="option" aria-selected={index === active}
        className={index === active ? "active" : ""} onMouseDown={event => { event.preventDefault(); choose(hit); }}>
        <MapPin size={16} aria-hidden="true" />
        <span><b>{hit.label}</b><small>{[hit.sublabel, hit.countyName].filter(Boolean).join(" · ")}</small></span>
      </li>)}
    </ul>}
    {message && <p className="address-message" role="status">{message}</p>}
  </div>;
}
