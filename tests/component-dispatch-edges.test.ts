import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";

const source = `app DispatchEdges
entity Card { title: string required }
persistence Store {
  stores Card
  consistency transactional
}
outbox Events { using Store retries 4 backoff exponential }
event CardChanged { id: string required }
query Cards: many<object { id: string }> {
  from Card as card
  select { id: card.id }
}
subscription CardFeed { on CardChanged }
serverState CardList { query Cards refreshOn CardFeed }
mutation Keep(id: string): string {
  transaction {
    emit CardChanged { id: id }
    return id
  }
}
mutation Drop(id: string): string {
  transaction {
    emit CardChanged { id: id }
    return id
  }
}
action KeepCard { invokes Keep }
action DropCard { invokes Drop }
designToken Spring { role "motion.spring" category number light 200 dark 200 }
designToken Time { role "motion.duration" category duration light 200 dark 200 }
component Deck {
  gesture swipe {
    set Drag.\`offsetX\` from offsetX
    threshold 100
    spring Spring
    duration Time
    on release when offsetX > 100 {
      dispatch KeepCard(id: "top")
    }
    render stack vertical {
      text "Card"
      button "Drop" { dispatch DropCard(id: "top") }
    }
  }
}
localState Drag {
  owner Deck
  field \`offsetX\`: decimal
}
derivedState Leaning {
  from Drag compute state.\`offsetX\` > 100.5
  exposeTo Deck
}
`;

describe("component dispatch edges", () => {
  it("reaches buttons nested inside a gesture's render tree", () => {
    const ir = compile(source);
    const dispatched = ir.edges
      .filter((edge) => edge.kind === "dispatches" && edge.from === "component.deck")
      .map((edge) => edge.to)
      .sort();
    expect(dispatched).toEqual(["action.drop-card", "action.keep-card"]);
  });
});
