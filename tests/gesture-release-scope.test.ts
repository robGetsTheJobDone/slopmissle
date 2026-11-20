import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createRuntimeReactiveViewModel, type RuntimeViewModelNode } from "@slopmissle/runtime";
import { lowerToUi } from "@slopmissle/ui";

const source = `app SwipeScope
entity Card { title: string required }
persistence Store {
  stores Card
  consistency transactional
}
outbox Events { using Store retries 4 backoff exponential }
query Cards: many<object { id: string }> {
  from Card as card
  select { id: card.id }
}
event CardChanged { id: string required }
subscription CardFeed { on CardChanged }
serverState CardList { query Cards refreshOn CardFeed }
mutation Keep(id: string, verdict: string): string {
  transaction {
    emit CardChanged { id: id }
    return id
  }
}
action KeepCard { invokes Keep }
designToken Spring { role "motion.spring" category number light 200 dark 200 }
designToken Time { role "motion.duration" category duration light 200 dark 200 }
component SwipeCard(cardId: string) {
  gesture swipe {
    set Drag.\`offsetX\` from offsetX
    threshold 100
    spring Spring
    duration Time
    on release when offsetX > 100 {
      dispatch KeepCard(id: cardId, verdict: "like")
    }
    render stack vertical {
      text "Card"
    }
  }
}
localState Drag {
  owner SwipeCard
  field \`offsetX\`: decimal
}
derivedState Leaning {
  from Drag compute state.\`offsetX\` > 100.5
  exposeTo SwipeCard
}
view Deck {
  title "Deck"
  data CardList
  stack vertical {
    repeat card in data {
      instance SwipeCard as deckCard { bind cardId to card.id }
    }
  }
}
`;

type GestureNode = { interaction: { gesture: NonNullable<RuntimeViewModelNode["interaction"]["gesture"]> } };

function findGesture(value: unknown): GestureNode | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const candidate = value as { interaction?: { gesture?: unknown } };
  if (candidate.interaction?.gesture) return value as GestureNode;
  for (const nested of Object.values(value)) {
    const found = findGesture(nested);
    if (found) return found;
  }
  return undefined;
}

describe("gesture release arguments", () => {
  const ui = lowerToUi(compile(source));

  it("keeps a component prop as a scope expression instead of rejecting it", () => {
    const component = ui.surfaces.find((surface) => surface.kind === "component")!;
    const release = JSON.parse(JSON.stringify(component.nodes)).find((node: { interaction: { gesture?: unknown } }) => node.interaction.gesture)
      .interaction.gesture.releases[0];
    expect(release.arguments).toEqual([
      { name: "id", expression: expect.objectContaining({ value: expect.objectContaining({ kind: "path" }) }) },
      { name: "verdict", value: "like" },
    ]);
  });

  it("binds the expression to the rendered card, so hosts only see literals", () => {
    const view = ui.surfaces.find((surface) => surface.kind === "view")!;
    const components = Object.fromEntries(
      ui.surfaces.filter((surface) => surface.kind === "component").map((surface) => [surface.id, surface.nodes]),
    );
    const model = createRuntimeReactiveViewModel(view.nodes, {
      roots: { data: [{ id: "card-7" }], state: {} },
      components,
    });
    const gesture = findGesture(model.snapshot.tree);
    expect(gesture?.interaction.gesture.releases?.[0]?.arguments).toEqual([
      { name: "id", value: "card-7" },
      { name: "verdict", value: "like" },
    ]);
    model.dispose();
  });
});
