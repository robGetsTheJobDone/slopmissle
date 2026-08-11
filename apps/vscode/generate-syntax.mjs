import { readFile, writeFile } from "node:fs/promises";

const grammar = await readFile("../../packages/dsl/src/slopmissle.langium", "utf8");
const keywordValues = [...grammar.matchAll(/'((?:\\.|[^'\\])*)'/g)]
  .map((match) => match[1].replace(/\\'/g, "'"))
  .filter((value) => /^[A-Za-z][A-Za-z0-9]*$/.test(value));
const keywords = [...new Set(keywordValues)].sort();
const declarationUnion = /type Declaration\s*=\s*([^;]+);/u.exec(grammar)?.[1] ?? "";
const declarationTypes = declarationUnion.match(/[A-Za-z][A-Za-z0-9]*/gu) ?? [];
const declarationRuleTypes = new Set(["Model", "ModuleDeclaration", "BuildTarget", ...declarationTypes]);
const declarations = [...grammar.matchAll(/^(?:entry\s+)?[A-Za-z][A-Za-z0-9]*\s+returns\s+([A-Za-z][A-Za-z0-9]*):\s*\n?\s*'([A-Za-z][A-Za-z0-9]*)'/gmu)]
  .filter(([, type]) => declarationRuleTypes.has(type))
  .map(([, , keyword]) => keyword)
  .filter((keyword, index, values) => values.indexOf(keyword) === index)
  .sort();
const types = keywords.filter((keyword) =>
  /^(?:string|integer|decimal|boolean|date|timestamp|duration|uuid|json|list|optional|reference|union)$/u.test(keyword),
);
const constants = keywords.filter((keyword) => /^(?:true|false|null)$/u.test(keyword));
const remaining = keywords.filter((keyword) =>
  !declarations.includes(keyword) && !types.includes(keyword) && !constants.includes(keyword),
);
const alternation = (values) => values.map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

const syntax = {
  $schema: "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
  name: "Slopmissle",
  scopeName: "source.slopmissle",
  patterns: [
    { include: "#comments" },
    { include: "#strings" },
    { include: "#escapedIdentifiers" },
    { include: "#declarationNames" },
    { include: "#propertyNames" },
    { include: "#functionCalls" },
    { include: "#numbers" },
    { include: "#types" },
    { include: "#constants" },
    { include: "#keywords" },
    { include: "#operators" },
  ],
  repository: {
    comments: { name: "comment.line.number-sign.slopmissle", match: "#.*$" },
    strings: {
      name: "string.quoted.double.slopmissle",
      begin: '"', end: '"',
      patterns: [{ name: "constant.character.escape.slopmissle", match: "\\\\." }],
    },
    escapedIdentifiers: { name: "variable.other.slopmissle", match: "`[A-Za-z][A-Za-z0-9_]*`" },
    declarationNames: {
      match: `\\b(${alternation(declarations)})\\s+([A-Za-z][A-Za-z0-9_]*)`,
      captures: {
        1: { name: "keyword.declaration.slopmissle" },
        2: { name: "entity.name.type.slopmissle" },
      },
    },
    propertyNames: { name: "variable.other.property.slopmissle", match: "\\b[A-Za-z][A-Za-z0-9_]*(?=\\s*:)" },
    functionCalls: { name: "entity.name.function.slopmissle", match: "\\b[A-Za-z][A-Za-z0-9_]*(?=\\s*\\()" },
    numbers: { name: "constant.numeric.slopmissle", match: "\\b[+-]?[0-9]+(?:\\.[0-9]+)?\\b" },
    types: { name: "storage.type.slopmissle", match: `\\b(?:${alternation(types)})\\b` },
    constants: { name: "constant.language.slopmissle", match: `\\b(?:${alternation(constants)})\\b` },
    keywords: { name: "keyword.control.slopmissle", match: `\\b(?:${alternation(remaining)})\\b` },
    operators: { name: "keyword.operator.slopmissle", match: "(?:==|!=|<=|>=|->|[+*/<>=-])" },
  },
};

await writeFile("syntaxes/slopmissle.tmLanguage.json", `${JSON.stringify(syntax, null, 2)}\n`);
