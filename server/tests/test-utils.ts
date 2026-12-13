import type { Express } from "express";

export type Row = Record<string, unknown>;
export type TableName = "applications" | "profiles" | "resumes" | "career_profiles"
  | "profile_education" | "profile_experiences" | "profile_projects" | "profile_skills" | "profile_certifications";
type Operation = "select" | "insert" | "update" | "delete" | "upsert";
type ServiceError = { message: string } | null;
type QueryResult = { data: Row | Row[] | null; error: ServiceError };
interface Query extends PromiseLike<QueryResult> {
  select: (columns?: string) => Query;
  insert: (value: Row) => Query;
  upsert: (value: Row, options: { onConflict: string }) => Query;
  update: (value: Row) => Query;
  delete: () => Query;
  eq: (key: string, value: unknown) => Query;
  or: (condition: string) => Query;
  not: (column: string, operator: string, value: string) => Query;
  contains: (column: string, value: Row) => Query;
  order: (key: string) => Query;
  range: (start: number, end: number) => Query;
  single: () => Promise<QueryResult>;
  maybeSingle: () => Promise<QueryResult>;
}
type AuthResult = {
  data: { user: Row | null };
  error: ServiceError;
};
type LoginResult = {
  data: { session: { access_token: string; expires_in: number } | null };
  error: ServiceError;
};

const users: Record<string, Row> = {
  "token-user-a": { id: "user-a", email: "a@example.com" },
  "token-user-b": { id: "user-b", email: "b@example.com" },
};

// Store fake database rows in memory for the tests.
export const database: Record<TableName, Row[]> = {
  applications: [],
  profiles: [],
  resumes: [],
  career_profiles: [],
  profile_education: [],
  profile_experiences: [],
  profile_projects: [],
  profile_skills: [],
  profile_certifications: [],
};
export const databaseErrors: Partial<Record<`${TableName}:${Operation}`, string>> = {};
let nextId = 1;

// Query-level fake, not a PostgreSQL/schema emulator. Constraint failures are
// injected explicitly through databaseErrors. It never enforces ownership for
// the controller: only actual eq() filters determine which rows are accessed.
function createQuery(table: TableName): Query {
  let operation: Operation = "select";
  let payload: Row | null = null;
  let returning = false;
  let conflictKey = "id";
  const orderKeys: string[] = [];
  let range: [number, number] | undefined;
  const filters: Array<[string, unknown]> = [];
  let matchesSalary: (row: Row) => boolean = () => true;
  let matchesContent: (row: Row) => boolean = () => true;
  let cachedResult: QueryResult | undefined;

  const execute = (): QueryResult => {
    if (cachedResult) return cachedResult;
    const configuredError = databaseErrors[`${table}:${operation}`];
    if (configuredError) {
      return (cachedResult = { data: null, error: { message: configuredError } });
    }

    const matchingRows = database[table].filter((row) =>
      filters.every(([key, value]) => row[key] === value) && matchesSalary(row) && matchesContent(row),
    );
    let rows = matchingRows;
    if (operation === "insert" && payload) {
      // Supabase omits undefined JSON properties when sending a mutation.
      const values = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
      const sequence = nextId++;
      const id = table.startsWith("profile_")
        ? `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`
        : `${table}-${sequence}`;
      rows = [{ id, ...values }];
      database[table].push(...rows);
    } else if (operation === "upsert" && payload) {
      const values = payload;
      const existing = database[table].find((row) => row[conflictKey] === values[conflictKey]);
      if (existing) Object.assign(existing, values);
      else database[table].push({ ...values });
    } else if (operation === "update" && payload) {
      matchingRows.forEach((row) => Object.assign(row, payload));
    } else if (operation === "delete") {
      database[table] = database[table].filter((row) => !matchingRows.includes(row));
    }
    if (orderKeys.length > 0) {
      rows.sort((first, second) => {
        for (const key of orderKeys) {
          const comparison = String(first[key] ?? "").localeCompare(String(second[key] ?? ""));
          if (comparison) return comparison;
        }
        return 0;
      });
    }
    if (range) rows = rows.slice(range[0], range[1] + 1);
    // Supabase mutations return no data unless followed by select(). Return
    // detached snapshots so response assertions cannot pass via shared objects.
    return (cachedResult = {
      data: operation === "select" || returning ? structuredClone(rows) : null,
      error: null,
    });
  };

  const toSingle = async (allowEmpty: boolean): Promise<QueryResult> => {
    const result = execute();
    if (result.error || result.data === null) return result;
    const rows = result.data as Row[];
    if (rows.length === 1) return { data: rows[0]!, error: null };
    if (allowEmpty && rows.length === 0) return { data: null, error: null };
    return { data: null, error: { message: "Expected a single row" } };
  };

  const query: Query = {
    select: jest.fn(() => {
      if (operation !== "select") returning = true;
      return query;
    }),
    insert: jest.fn((value: Row) => {
      operation = "insert";
      payload = value;
      return query;
    }),
    upsert: jest.fn((value: Row, { onConflict }) => {
      operation = "upsert";
      payload = value;
      conflictKey = onConflict;
      return query;
    }),
    update: jest.fn((value: Row) => {
      operation = "update";
      payload = value;
      return query;
    }),
    delete: jest.fn(() => {
      operation = "delete";
      return query;
    }),
    eq: jest.fn((key: string, value: unknown) => {
      filters.push([key, value]);
      return query;
    }),
    or: jest.fn((condition: string) => {
      const match = /^(salary_min|salary_max)\.is\.null,\1\.(gte|lte)\.(\d+)$/.exec(condition);
      if (!match) throw new Error(`Unsupported test filter: ${condition}`);
      const [, column, operator, value] = match;
      const bound = Number(value);
      matchesSalary = (row) => {
        const current = row[column];
        return current == null || (typeof current === "number" && (operator === "gte" ? current >= bound : current <= bound));
      };
      return query;
    }),
    not: jest.fn((column: string, operator: string, value: string) => {
      if (column !== "content" || operator !== "cs") throw new Error("Unsupported test filter");
      const { kind } = JSON.parse(value);
      matchesContent = ({ content }) => (content as { kind?: string } | null)?.kind !== kind;
      return query;
    }),
    contains: jest.fn((column: string, value: Row) => {
      matchesContent = (row) => Object.entries(value).every(([key, expected]) => (row[column] as Row | null)?.[key] === expected);
      return query;
    }),
    order: jest.fn((key: string) => {
      orderKeys.push(key);
      return query;
    }),
    range: jest.fn((start: number, end: number) => {
      range = [start, end];
      return query;
    }),
    single: jest.fn(() => toSingle(false)),
    maybeSingle: jest.fn(() => toSingle(true)),
    then: (resolve, reject) => Promise.resolve(execute()).then(resolve, reject),
  };
  return query;
}

const getUser = async (token: string): Promise<AuthResult> => {
  const user = users[token];
  return user
    ? { data: { user }, error: null }
    : { data: { user: null }, error: { message: "Invalid token" } };
};
const signUp: (credentials: {
  email: string; password: string; options: { data: { full_name: string } };
}) => Promise<{ error: ServiceError }> = async () => ({ error: null });
const signInWithPassword: (credentials: {
  email: string; password: string;
}) => Promise<LoginResult> = async () => ({
  data: { session: { access_token: "token-user-a", expires_in: 900 } }, error: null,
});
const signOut: (token: string, scope: string) => Promise<{ error: null }> = async () => ({ error: null });

export const mockSupabase = {
  auth: {
    getUser: jest.fn(getUser),
    signUp: jest.fn(signUp),
    signInWithPassword: jest.fn(signInWithPassword),
    admin: { signOut: jest.fn(signOut) },
  },
  from: jest.fn((table: TableName) => createQuery(table)),
};
export const mockAttachmentStorage = {
  upload: jest.fn(),
  remove: jest.fn(),
  exists: jest.fn(),
  createSignedUrl: jest.fn(),
};
export const mockAttachmentBucket = jest.fn();
export const mockAttachmentRpc = jest.fn();
const authenticatedClient = { from: mockSupabase.from, storage: { from: mockAttachmentBucket }, rpc: mockAttachmentRpc };
export const mockCreateSupabaseClient = jest.fn((token?: string) =>
  token ? authenticatedClient : { auth: mockSupabase.auth },
);

// Mock before importing app: no real Supabase client (or credentials) is loaded.
jest.doMock("../src/db/supabase-client", () => ({
  __esModule: true,
  createSupabaseClient: mockCreateSupabaseClient,
}));
export const app = require("../src/app").default as Express;

// Build a request cookie for a fake signed-in user.
export function asUser(token = "token-user-a") {
  return { Cookie: `adaptyn-session=${token}` };
}

// Reset the fake database and mocks before every test.
beforeEach(() => {
  for (const table of Object.keys(database) as TableName[]) database[table] = [];
  for (const key of Object.keys(databaseErrors)) {
    delete databaseErrors[key as keyof typeof databaseErrors];
  }
  nextId = 1;
  jest.resetAllMocks();
  mockCreateSupabaseClient.mockImplementation((token) =>
    token ? authenticatedClient : { auth: mockSupabase.auth },
  );
  mockAttachmentBucket.mockReturnValue(mockAttachmentStorage);
  mockSupabase.from.mockImplementation((table) => createQuery(table));
  mockSupabase.auth.getUser.mockImplementation(getUser);
  mockSupabase.auth.signUp.mockImplementation(signUp);
  mockSupabase.auth.signInWithPassword.mockImplementation(signInWithPassword);
  mockSupabase.auth.admin.signOut.mockImplementation(signOut);
});
