import { describe, expect, it } from "vitest";
import {
  planRelationalMigration,
  relationalIrSchema,
  relationalSchemaFingerprint,
  type RelationalIr,
  type RelationalTable,
} from "@slopmissle/relational";

function table(
  id: string,
  name: string,
  overrides: Partial<RelationalTable> = {},
): RelationalTable {
  return {
    id,
    sourceNodeId: id.replace("table:", "entity."),
    name,
    columns: [
      { id: `${id}:id`, name: "id", type: "uuid", nullable: false },
      {
        id: `${id}:name`,
        sourceNodeId: `${id}:field:name`,
        name: "name",
        type: "text",
        nullable: false,
      },
    ],
    primaryKey: [`${id}:id`],
    indexes: [],
    foreignKeys: [],
    checks: [],
    ...overrides,
  };
}

function relational(
  databases: RelationalIr["databases"],
): RelationalIr {
  return { schemaVersion: 1, databases };
}

function database(
  id: string,
  name: string,
  tables: RelationalTable[],
): RelationalIr["databases"][number] {
  return {
    id,
    sourceNodeId: id.replace("database:", "persistence."),
    name,
    tables,
  };
}

describe("relational migration planning", () => {
  it("plans every table in a newly added database and only new tables in an existing database", () => {
    const retained = table("table:restaurant", "restaurant");
    const review = table("table:review", "review");
    const audit = table("table:audit", "audit");
    const plan = planRelationalMigration(
      relational([database("database:main", "main", [retained])]),
      relational([
        database("database:main", "main", [retained, review]),
        database("database:archive", "archive", [audit]),
      ]),
    );

    expect(plan.diagnostics).toEqual([]);
    expect(plan.operations).toEqual([
      expect.objectContaining({ kind: "createTable", databaseId: "database:main", table: review }),
      expect.objectContaining({ kind: "createTable", databaseId: "database:archive", table: audit }),
    ]);
  });

  it("reports removed databases and tables instead of silently dropping them", () => {
    const retained = table("table:restaurant", "restaurant");
    const removed = table("table:review", "review");
    const previous = relational([
      database("database:main", "main", [retained, removed]),
      database("database:archive", "archive", [table("table:audit", "audit")]),
    ]);
    const next = relational([database("database:main", "main", [retained])]);

    expect(planRelationalMigration(previous, next).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "MANUAL_TABLE_REMOVAL",
          targetId: "table:review",
          message: "Table table:review was removed; destructive migrations are never planned automatically",
        }),
        expect.objectContaining({
          code: "MANUAL_DATABASE_REMOVAL",
          targetId: "database:archive",
          message: "Database database:archive was removed; destructive migrations are never planned automatically",
        }),
      ]),
    );
  });

  it("represents stable-identity database and table renames as manual changes", () => {
    const previous = relational([
      database("database:main", "main", [table("table:restaurant", "restaurant")]),
    ]);
    const next = relational([
      database("database:main", "primary", [table("table:restaurant", "venue")]),
    ]);

    expect(planRelationalMigration(previous, next).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "MANUAL_DATABASE_RENAME",
          targetId: "database:main",
          message: expect.stringContaining("main to primary"),
        }),
        expect.objectContaining({
          code: "MANUAL_TABLE_RENAME",
          targetId: "table:restaurant",
          message: expect.stringContaining("restaurant to venue"),
        }),
      ]),
    );
  });

  it("distinguishes column renames from removals and manual shape changes", () => {
    const beforeTable = table("table:restaurant", "restaurant", {
      columns: [
        ...table("table:restaurant", "restaurant").columns,
        { id: "table:restaurant:obsolete", name: "obsolete", type: "text", nullable: true },
      ],
    });
    const renamedColumn = {
      ...beforeTable.columns[1]!,
      name: "display_name",
      type: "json" as const,
      nullable: true,
    };
    const afterTable = {
      ...beforeTable,
      columns: [beforeTable.columns[0]!, renamedColumn],
    };

    const plan = planRelationalMigration(
      relational([database("database:main", "main", [beforeTable])]),
      relational([database("database:main", "main", [afterTable])]),
    );

    expect(plan.operations).toContainEqual(expect.objectContaining({
      kind: "renameColumn",
      columnId: "table:restaurant:name",
      from: "name",
      to: "display_name",
    }));
    expect(plan.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: "MANUAL_COLUMN_CHANGE",
        targetId: "table:restaurant:name",
        message: "Column table:restaurant:name changed type, nullability, or system-managed behavior and requires an explicit migration strategy",
      }),
      expect.objectContaining({
        code: "MANUAL_COLUMN_REMOVAL",
        targetId: "table:restaurant:obsolete",
        message: "Column table:restaurant:obsolete was removed; destructive migrations are never planned automatically",
      }),
    ]));
  });

  it.each([
    ["type", { type: "json" as const }],
    ["nullability", { nullable: true }],
  ])("reports an isolated column %s change", (_change, columnChange) => {
    const beforeTable = table("table:restaurant", "restaurant");
    const afterTable = {
      ...beforeTable,
      columns: beforeTable.columns.map((column) =>
        column.id === "table:restaurant:name"
          ? { ...column, ...columnChange }
          : column
      ),
    };

    expect(planRelationalMigration(
      relational([database("database:main", "main", [beforeTable])]),
      relational([database("database:main", "main", [afterTable])]),
    ).diagnostics).toContainEqual(expect.objectContaining({
      code: "MANUAL_COLUMN_CHANGE",
      targetId: "table:restaurant:name",
    }));
  });

  it("reports a system-management-only column change", () => {
    const beforeTable = table("table:restaurant", "restaurant", {
      columns: table("table:restaurant", "restaurant").columns.map((column) =>
        column.id === "table:restaurant:name"
          ? { ...column, type: "timestamp" as const }
          : column
      ),
    });
    const afterTable = {
      ...beforeTable,
      columns: beforeTable.columns.map((column) =>
        column.id === "table:restaurant:name"
          ? { ...column, systemManaged: "createdAt" as const }
          : column
      ),
    };

    expect(planRelationalMigration(
      relational([database("database:main", "main", [beforeTable])]),
      relational([database("database:main", "main", [afterTable])]),
    ).diagnostics).toContainEqual({
      code: "MANUAL_COLUMN_CHANGE",
      targetId: "table:restaurant:name",
      message: "Column table:restaurant:name changed type, nullability, or system-managed behavior and requires an explicit migration strategy",
    });
  });

  it("detects constraint changes but ignores constraint declaration order", () => {
    const firstIndex = {
      id: "index:restaurant:name",
      name: "restaurant_name_idx",
      columns: ["table:restaurant:name"],
      unique: false,
    };
    const secondIndex = {
      id: "index:restaurant:id",
      name: "restaurant_id_uidx",
      columns: ["table:restaurant:id"],
      unique: true,
    };
    const previousTable = table("table:restaurant", "restaurant", {
      indexes: [firstIndex, secondIndex],
    });
    const reorderedTable = table("table:restaurant", "restaurant", {
      indexes: [secondIndex, firstIndex],
    });
    const changedTable = table("table:restaurant", "restaurant", {
      indexes: [secondIndex, { ...firstIndex, unique: true }],
    });
    const previous = relational([database("database:main", "main", [previousTable])]);

    expect(planRelationalMigration(
      previous,
      relational([database("database:main", "main", [reorderedTable])]),
    ).diagnostics).toEqual([]);
    expect(planRelationalMigration(
      previous,
      relational([database("database:main", "main", [changedTable])]),
    ).diagnostics).toContainEqual(expect.objectContaining({
      code: "MANUAL_CONSTRAINT_CHANGE",
      targetId: "table:restaurant",
    }));
    expect(planRelationalMigration(
      previous,
      relational([database("database:main", "main", [{
        ...previousTable,
        primaryKey: ["table:restaurant:name"],
      }])]),
    ).diagnostics).toContainEqual(expect.objectContaining({
      code: "MANUAL_CONSTRAINT_CHANGE",
      targetId: "table:restaurant",
      message: expect.stringContaining("primary keys"),
    }));
  });

  it.each(["add", "remove", "rename"] as const)(
    "reports a constraint %s as manual",
    (change) => {
      const index = {
        id: "index:restaurant:name",
        name: "restaurant_name_idx",
        columns: ["table:restaurant:name"],
        unique: false,
      };
      const beforeTable = table("table:restaurant", "restaurant", {
        indexes: change === "add" ? [] : [index],
      });
      const afterTable = table("table:restaurant", "restaurant", {
        indexes: change === "remove"
          ? []
          : [{ ...index, ...(change === "rename" ? { name: "restaurant_display_name_idx" } : {}) }],
      });

      expect(planRelationalMigration(
        relational([database("database:main", "main", [beforeTable])]),
        relational([database("database:main", "main", [afterTable])]),
      ).diagnostics).toContainEqual(expect.objectContaining({
        code: "MANUAL_CONSTRAINT_CHANGE",
        targetId: "table:restaurant",
      }));
    },
  );

  it("treats composite key and index ordering as semantic", () => {
    const columns = [
      { id: "column:membership:tenant", name: "tenant_id", type: "uuid" as const, nullable: false },
      { id: "column:membership:user", name: "user_id", type: "uuid" as const, nullable: false },
    ];
    const beforeTable = table("table:membership", "membership", {
      columns,
      primaryKey: columns.map((column) => column.id),
      indexes: [{
        id: "index:membership:lookup",
        name: "membership_lookup_idx",
        columns: columns.map((column) => column.id),
        unique: false,
      }],
    });
    const afterTable = {
      ...beforeTable,
      primaryKey: [...beforeTable.primaryKey].reverse(),
      indexes: beforeTable.indexes.map((index) => ({
        ...index,
        columns: [...index.columns].reverse(),
      })),
    };
    const before = relational([database("database:main", "main", [beforeTable])]);
    const after = relational([database("database:main", "main", [afterTable])]);

    expect(planRelationalMigration(before, after).diagnostics).toContainEqual(
      expect.objectContaining({ code: "MANUAL_CONSTRAINT_CHANGE" }),
    );
    expect(relationalSchemaFingerprint(after)).not.toBe(relationalSchemaFingerprint(before));
  });

  it("returns an empty deterministic plan for an unchanged schema", () => {
    const schema = relational([
      database("database:main", "main", [table("table:restaurant", "restaurant")]),
    ]);

    expect(planRelationalMigration(schema, structuredClone(schema))).toEqual({
      operations: [],
      diagnostics: [],
      targetSchemaFingerprint: relationalSchemaFingerprint(schema),
    });
  });

  it("fingerprints semantically equivalent collection order deterministically", () => {
    const firstIndex = {
      id: "index:restaurant:name",
      name: "restaurant_name_idx",
      columns: ["table:restaurant:name"],
      unique: false,
    };
    const secondIndex = {
      id: "index:restaurant:id",
      name: "restaurant_id_uidx",
      columns: ["table:restaurant:id"],
      unique: true,
    };
    const restaurant = table("table:restaurant", "restaurant", {
      indexes: [firstIndex, secondIndex],
    });
    const review = table("table:review", "review");
    const canonical = relational([
      database("database:main", "main", [restaurant, review]),
      database("database:archive", "archive", []),
    ]);
    const reordered = relational([
      database("database:archive", "archive", []),
      database("database:main", "main", [
        review,
        {
          ...restaurant,
          columns: [...restaurant.columns].reverse(),
          indexes: [...restaurant.indexes].reverse(),
        },
      ]),
    ]);

    expect(relationalSchemaFingerprint(reordered)).toBe(
      relationalSchemaFingerprint(canonical),
    );
    expect(relationalSchemaFingerprint(relational([
      database("database:main", "main", [{
        ...restaurant,
        indexes: [{ ...firstIndex, columns: [...firstIndex.columns, "table:restaurant:id"] }, secondIndex],
      }, review]),
      database("database:archive", "archive", []),
    ]))).not.toBe(relationalSchemaFingerprint(canonical));
  });

  it("keeps both 32-bit fingerprint halves zero-padded", () => {
    const fingerprint = (name: string) => relationalSchemaFingerprint(relational([
      database("database:x", name, []),
    ]));
    expect(fingerprint("x10")).toBe("078abf878f0a1a83");
    expect(fingerprint("x11")).toBe("831ea332024f1e9e");
  });

  it("treats explicitly undefined optional properties as absent", () => {
    const absent = relational([
      database("database:x", "x", [table("table:x", "x")]),
    ]);
    const explicitUndefined = structuredClone(absent);
    explicitUndefined.databases[0]!.tables[0]!.columns[0]!.sourceNodeId = undefined;

    expect(relationalSchemaFingerprint(explicitUndefined)).toBe(
      relationalSchemaFingerprint(absent),
    );
  });
});

describe("relational IR graph integrity", () => {
  function graph(): RelationalIr {
    const account = table("table:account", "account", {
      columns: [
        { id: "column:account:id", name: "id", type: "uuid", nullable: false },
        { id: "column:account:tenant", name: "tenant_id", type: "uuid", nullable: false },
      ],
      primaryKey: ["column:account:id", "column:account:tenant"],
    });
    const order = table("table:order", "order", {
      columns: [
        { id: "column:order:id", name: "id", type: "uuid", nullable: false },
        { id: "column:order:account", name: "account_id", type: "uuid", nullable: false },
        { id: "column:order:tenant", name: "tenant_id", type: "uuid", nullable: false },
      ],
      primaryKey: ["column:order:id"],
      indexes: [{
        id: "index:order:account",
        name: "order_account_idx",
        columns: ["column:order:account", "column:order:tenant"],
        unique: false,
      }],
      foreignKeys: [{
        id: "foreign-key:order:account",
        sourceNodeId: "relation.order.account",
        name: "order_account_fk",
        columns: ["column:order:account", "column:order:tenant"],
        targetTableId: "table:account",
        targetTableName: "account",
        targetColumns: ["column:account:id", "column:account:tenant"],
        targetColumnNames: ["id", "tenant_id"],
      }],
      checks: [{
        id: "check:order:tenant",
        sourceNodeId: "invariant.order.tenant",
        name: "order_tenant_check",
        expression: { kind: "literal", value: true },
        columnId: "column:order:tenant",
        operator: "gt",
        value: 0,
      }],
    });
    return relational([database("database:main", "main", [account, order])]);
  }

  const invalidCases: Array<{
    name: string;
    mutate(schema: RelationalIr): void;
    message: RegExp;
  }> = [
    {
      name: "database ID",
      mutate: (schema) => { schema.databases.push({ ...structuredClone(schema.databases[0]!), name: "other" }); },
      message: /duplicate database id/i,
    },
    {
      name: "database name",
      mutate: (schema) => { schema.databases.push({ ...structuredClone(schema.databases[0]!), id: "database:other" }); },
      message: /duplicate database name/i,
    },
    {
      name: "table ID",
      mutate: (schema) => { schema.databases[0]!.tables.push({ ...structuredClone(schema.databases[0]!.tables[0]!), name: "other" }); },
      message: /duplicate table id/i,
    },
    {
      name: "table name",
      mutate: (schema) => { schema.databases[0]!.tables.push({ ...structuredClone(schema.databases[0]!.tables[0]!), id: "table:other" }); },
      message: /duplicate table name/i,
    },
    {
      name: "column ID",
      mutate: (schema) => { schema.databases[0]!.tables[0]!.columns[1]!.id = "column:account:id"; },
      message: /duplicate column id/i,
    },
    {
      name: "column name",
      mutate: (schema) => { schema.databases[0]!.tables[0]!.columns[1]!.name = "id"; },
      message: /duplicate column name/i,
    },
    {
      name: "constraint ID",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.checks[0]!.id = "index:order:account"; },
      message: /duplicate constraint id/i,
    },
    {
      name: "constraint name",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.checks[0]!.name = "order_account_idx"; },
      message: /duplicate constraint name/i,
    },
    {
      name: "primary-key reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.primaryKey = ["column:missing"]; },
      message: /primary key.*unknown column/i,
    },
    {
      name: "duplicate primary-key reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.primaryKey = ["column:order:id", "column:order:id"]; },
      message: /primary key.*duplicate column/i,
    },
    {
      name: "index reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.indexes[0]!.columns = ["column:missing"]; },
      message: /index.*unknown column/i,
    },
    {
      name: "duplicate index reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.indexes[0]!.columns = ["column:order:id", "column:order:id"]; },
      message: /index.*duplicate column/i,
    },
    {
      name: "foreign-key local reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.columns[0] = "column:missing"; },
      message: /foreign key.*unknown local column/i,
    },
    {
      name: "duplicate foreign-key local reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.columns = ["column:order:id", "column:order:id"]; },
      message: /foreign key.*duplicate local column/i,
    },
    {
      name: "duplicate foreign-key target reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetColumns = ["column:account:id", "column:account:id"]; },
      message: /foreign key.*duplicate target column/i,
    },
    {
      name: "foreign-key target",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetTableId = "table:missing"; },
      message: /foreign key.*unknown target table/i,
    },
    {
      name: "foreign-key target table name",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetTableName = "wrong"; },
      message: /foreign key.*target table name/i,
    },
    {
      name: "foreign-key target reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetColumns[0] = "column:missing"; },
      message: /foreign key.*unknown target column/i,
    },
    {
      name: "foreign-key arity",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetColumns.pop(); },
      message: /foreign key.*arity/i,
    },
    {
      name: "foreign-key target names",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.foreignKeys[0]!.targetColumnNames[0] = "wrong"; },
      message: /foreign key.*target column name/i,
    },
    {
      name: "check reference",
      mutate: (schema) => { schema.databases[0]!.tables[1]!.checks[0]!.columnId = "column:missing"; },
      message: /check.*unknown column/i,
    },
  ];

  it.each(invalidCases)("rejects a malformed $name", ({ mutate, message }) => {
    const schema = graph();
    mutate(schema);
    expect(() => relationalIrSchema.parse(schema)).toThrow(message);
  });

  it("makes migration planning validate both input graphs", () => {
    const malformedPrevious = graph();
    malformedPrevious.databases[0]!.tables[1]!.primaryKey = ["column:missing"];
    expect(() => planRelationalMigration(malformedPrevious, graph())).toThrow(/primary key.*unknown column/i);

    const malformedNext = graph();
    malformedNext.databases[0]!.tables[1]!.checks[0]!.columnId = "column:missing";
    expect(() => planRelationalMigration(graph(), malformedNext)).toThrow(/check.*unknown column/i);
  });

  it("reports foreign-key and check renames and composite FK reordering", () => {
    const before = graph();
    const renamed = graph();
    renamed.databases[0]!.tables[1]!.foreignKeys[0]!.name = "order_account_reference_fk";
    renamed.databases[0]!.tables[1]!.checks[0]!.name = "order_tenant_positive_check";
    expect(planRelationalMigration(before, renamed).diagnostics).toContainEqual(
      expect.objectContaining({ code: "MANUAL_CONSTRAINT_CHANGE", targetId: "table:order" }),
    );

    const reordered = graph();
    const foreignKey = reordered.databases[0]!.tables[1]!.foreignKeys[0]!;
    foreignKey.columns.reverse();
    foreignKey.targetColumns.reverse();
    foreignKey.targetColumnNames.reverse();
    expect(planRelationalMigration(before, reordered).diagnostics).toContainEqual(
      expect.objectContaining({ code: "MANUAL_CONSTRAINT_CHANGE", targetId: "table:order" }),
    );
  });

  it("treats foreign-key and check declaration order as non-semantic", () => {
    const before = graph();
    const order = before.databases[0]!.tables[1]!;
    order.foreignKeys.push({
      ...structuredClone(order.foreignKeys[0]!),
      id: "foreign-key:order:tenant",
      name: "order_tenant_fk",
    });
    order.checks.push({
      ...structuredClone(order.checks[0]!),
      id: "check:order:id",
      name: "order_id_check",
      columnId: "column:order:id",
    });
    const reordered = structuredClone(before);
    reordered.databases[0]!.tables[1]!.foreignKeys.reverse();
    reordered.databases[0]!.tables[1]!.checks.reverse();

    expect(relationalSchemaFingerprint(reordered)).toBe(relationalSchemaFingerprint(before));
    expect(planRelationalMigration(before, reordered).diagnostics).toEqual([]);
  });

  it("detects an isolated check constraint change", () => {
    const before = graph();
    const changed = structuredClone(before);
    changed.databases[0]!.tables[1]!.checks[0]!.operator = "gte";

    expect(planRelationalMigration(before, changed).diagnostics).toContainEqual(
      expect.objectContaining({
        code: "MANUAL_CONSTRAINT_CHANGE",
        targetId: "table:order",
      }),
    );
  });
});
