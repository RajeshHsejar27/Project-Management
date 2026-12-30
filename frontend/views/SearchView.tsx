import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Search as SearchIcon, Folder, Key, Database, Server, Globe, CreditCard, User, Cloud, Box, X } from "lucide-react";
import Sidebar from "../layout/Sidebar";

const typeIcons: Record<string, any> = {
  project: Folder,
  variable: Key,
  database: Database,
  server: Server,
  api: Globe,
  subscription: CreditCard,
  account: User,
  hosting: Cloud,
  custom: Box,
};

import type {Entity,EntityRow} from "../../shared/types";
interface SearchResult {
  entity: Entity;
  matchedIn: "name" | "key" | "value" | "type";
  matchedRow?: EntityRow;
  highlight: string;
}

export default function SearchView() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [filters, setFilters] = useState({
    type: "" as string,
    hasSecrets: false,
    hasRelationships: false,
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSearch = async () => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setIsSearching(true);

    const entities = await window.entityAPI.list();
    const relationships = await window.relationshipAPI.list();
    const grouped=new Map<string,EntityRow[]>();
    for(const row of await window.entityRowAPI.listByEntityIds(entities.map(e=>e.id))){
      if(!grouped.has(row.entity_id))grouped.set(row.entity_id,[]);
      grouped.get(row.entity_id)!.push(row);
    }
    const q = query.toLowerCase();
    const searchResults: SearchResult[] = [];

    for (const entity of entities) {
      let matched = false;

      // Check name
      if (entity.name.toLowerCase().includes(q)) {
        searchResults.push({
          entity,
          matchedIn: "name",
          highlight: entity.name,
        });
        matched = true;
      }

      // Check type
      if (!matched && entity.type.toLowerCase().includes(q)) {
        searchResults.push({
          entity,
          matchedIn: "type",
          highlight: entity.type,
        });
        matched = true;
      }

      // Check rows (keys and values)
      if (!matched) {
        const rows = grouped.get(entity.id)??[];
        for (const row of rows) {
          if (row.row_key.toLowerCase().includes(q)) {
            searchResults.push({
              entity,
              matchedIn: "key",
              matchedRow: row,
              highlight: row.row_key,
            });
            matched = true;
            break;
          }
          if (!row.is_secret && (row.row_value || "").toLowerCase().includes(q)) {
            searchResults.push({
              entity,
              matchedIn: "value",
              matchedRow: row,
              highlight: row.row_value,
            });
            matched = true;
            break;
          }
        }
      }
    }

    // Apply filters
    let filtered = searchResults;
    if (filters.type) {
      filtered = filtered.filter((r) => r.entity.type === filters.type);
    }
    if (filters.hasSecrets) {
      const withSecrets: SearchResult[] = [];
      for (const r of filtered) {
        const rows = grouped.get(r.entity.id)??[];
        if ((rows).some((row) => row.is_secret === 1)) {
          withSecrets.push(r);
        }
      }
      filtered = withSecrets;
    }
    if (filters.hasRelationships) {
      const entityIds = new Set(relationships.map((r: any) => r.source_id).concat((relationships as any[]).map((r: any) => r.target_id)));
      filtered = filtered.filter((r) => entityIds.has(r.entity.id));
    }

    setResults(filtered);
    setIsSearching(false);
  };

  const highlightMatch = (text: string, query: string) => {
    if (!query) return text;
    const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    const parts = text.split(regex);
    return parts.map((part, i) =>
      regex.test(part) ? (
        <mark key={i} className="bg-amber-200 dark:bg-amber-700/50 text-slate-900 dark:text-slate-100 rounded px-0.5">
          {part}
        </mark>
      ) : (
        <span key={i}>{part}</span>
      )
    );
  };

  return (
    <div className="flex w-full h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-3">Search</h1>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <SearchIcon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                placeholder="Search cards, keys, values..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
              />
              {query && (
                <button
                  onClick={() => { setQuery(""); setResults([]); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={handleSearch}
              className="px-4 py-2 text-sm pm-accent-bg hover:brightness-110 text-white rounded-md transition-colors"
            >
              Search
            </button>
          </div>

          {/* Filters */}
          <div className="flex items-center gap-3 mt-3">
            <select
              value={filters.type}
              onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
              className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none"
            >
              <option value="">All Types</option>
              {["project", "variable", "database", "server", "api", "subscription", "account", "hosting", "custom"].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.hasSecrets}
                onChange={(e) => setFilters((f) => ({ ...f, hasSecrets: e.target.checked }))}
                className="rounded"
              />
              Has Secrets
            </label>
            <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.hasRelationships}
                onChange={(e) => setFilters((f) => ({ ...f, hasRelationships: e.target.checked }))}
                className="rounded"
              />
              Has Connections
            </label>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isSearching ? (
            <div className="text-center text-slate-400 py-20">Searching...</div>
          ) : results.length > 0 ? (
            <div className="space-y-3">
              <div className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                {results.length} result{results.length !== 1 ? "s" : ""}
              </div>
              {results.map((result, index) => {
                const Icon = typeIcons[result.entity.type] || Box;
                return (
                  <div
                    key={`${result.entity.id}-${index}`}
                    onClick={() => navigate("/graph")}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm hover:shadow-md hover:border-violet-200 dark:hover:border-violet-800 transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: result.entity.color || "#64748b" }}
                      />
                      <Icon size={14} className="text-slate-400" />
                      <span className="text-[10px] uppercase text-slate-400">{result.entity.type}</span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {result.matchedIn === "name" ? (
                        <>{highlightMatch(result.entity.name, query)}</>
                      ) : (
                        result.entity.name
                      )}
                    </div>
                    {result.matchedIn !== "name" && (
                      <div className="text-sm text-slate-600 dark:text-slate-400">
                        {result.matchedIn === "type" && (
                          <span>Matched in type: {highlightMatch(result.entity.type, query)}</span>
                        )}
                        {result.matchedIn === "key" && result.matchedRow && (
                          <span>
                            Key: {highlightMatch(result.matchedRow.row_key, query)}
                            {result.matchedRow.row_value && (
                              <span className="text-slate-400"> → {result.matchedRow.is_secret === 1 ? "••••••••" : result.matchedRow.row_value}</span>
                            )}
                          </span>
                        )}
                        {result.matchedIn === "value" && result.matchedRow && !result.matchedRow.is_secret && (
                          <span>
                            Key: {result.matchedRow.row_key} → {highlightMatch(result.matchedRow.row_value, query)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : query ? (
            <div className="text-center text-slate-400 py-20">
              <SearchIcon size={48} className="mx-auto mb-4 opacity-50" />
              <p>No results found for "{query}"</p>
            </div>
          ) : (
            <div className="text-center text-slate-400 py-20">
              <SearchIcon size={48} className="mx-auto mb-4 opacity-50" />
              <p>Enter a search term to find cards, keys, and values.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
