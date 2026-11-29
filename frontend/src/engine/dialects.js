/**
 * The rules that differ between database products. The engine reads these flags;
 * it does not contain `if (database === ...)` checks.
 */
const base = {
  // row limiting
  limit: false,
  limitComma: false,
  top: false,
  fetch: false,
  offsetOnly: false,
  // quoting and comments
  backtick: false,
  bracket: false,
  doubleQuoteIsText: false,
  hashComment: false,
  dashNeedsSpace: false,
  // comparing and sorting
  caseInsensitive: false,
  likeInsensitive: false,
  nullsFirst: false,
  // arithmetic
  integerDivision: false,
  integerAverage: false,
  divideByZeroIsNull: false,
  concatPipes: true,
  concatPlus: false,
  // grouping and aliases
  looseGrouping: false,
  aliasInWhere: false,
  aliasInGroupBy: false,
  aliasInHaving: false,
  // statements
  fullJoin: true,
  addColumnKeyword: true,
  grants: true,
  truncate: true,
  looseTypes: false,
  // transactions: 'mysql' | 'postgres' | 'sqlite' | 'tsql'
  transactions: 'postgres',
  ddlCommits: false,
};

const COMMON_TYPES = 'INT INTEGER SMALLINT BIGINT DECIMAL NUMERIC FLOAT VARCHAR CHAR DATE TIMESTAMP';
const types = (extra) => new Set(`${COMMON_TYPES} ${extra}`.split(' '));

const mysql = {
  ...base,
  id: 'mysql',
  name: 'MySQL',
  limit: true,
  limitComma: true,
  backtick: true,
  doubleQuoteIsText: true,
  hashComment: true,
  dashNeedsSpace: true,
  caseInsensitive: true,
  likeInsensitive: true,
  nullsFirst: true,
  divideByZeroIsNull: true,
  concatPipes: false,
  aliasInGroupBy: true,
  aliasInHaving: true,
  fullJoin: false,
  transactions: 'mysql',
  ddlCommits: true,
  types: types('TINYINT DOUBLE TEXT DATETIME BOOLEAN'),
};

const sqlserver = {
  ...base,
  id: 'sqlserver',
  name: 'Microsoft SQL Server',
  top: true,
  fetch: true,
  bracket: true,
  caseInsensitive: true,
  likeInsensitive: true,
  nullsFirst: true,
  integerDivision: true,
  integerAverage: true,
  concatPipes: false,
  concatPlus: true,
  addColumnKeyword: false,
  transactions: 'tsql',
  types: types('TINYINT NVARCHAR NCHAR BIT TEXT DATETIME'),
};

const postgresql = {
  ...base,
  id: 'postgresql',
  name: 'PostgreSQL',
  limit: true,
  fetch: true,
  offsetOnly: true,
  integerDivision: true,
  aliasInGroupBy: true,
  types: types('TEXT BOOLEAN REAL'),
};

const sqlite = {
  ...base,
  id: 'sqlite',
  name: 'SQLite',
  limit: true,
  limitComma: true,
  backtick: true,
  bracket: true,
  likeInsensitive: true,
  nullsFirst: true,
  integerDivision: true,
  divideByZeroIsNull: true,
  looseGrouping: true,
  aliasInWhere: true,
  aliasInGroupBy: true,
  aliasInHaving: true,
  grants: false,
  truncate: false,
  looseTypes: true,
  transactions: 'sqlite',
  types: types('TINYINT DOUBLE TEXT DATETIME BOOLEAN REAL BLOB NVARCHAR'),
};

export const DIALECTS = [mysql, postgresql, sqlserver, sqlite];

export const getDialect = (id) => DIALECTS.find((d) => d.id === id) || DIALECTS[0];
