import {
  createDefaultCoreModule,
  createDefaultSharedCoreModule,
  DefaultValueConverter,
  EmptyFileSystem,
  inject,
  type CstNode,
  type GrammarAST,
  type LangiumCoreServices,
  type LangiumSharedCoreServices,
  type Module,
  type PartialLangiumCoreServices,
  type ValueType,
} from "langium";
import {
  createDefaultModule as createDefaultLspModule,
  createDefaultSharedModule as createDefaultSharedLspModule,
  type DefaultSharedModuleContext,
  type LangiumServices,
  type LangiumSharedServices,
  type PartialLangiumServices,
  type PartialLangiumSharedServices,
} from "langium/lsp";
import { SlopmissleCodeActionProvider, SlopmissleCompletionProvider, SlopmissleFormatter, SlopmissleHoverProvider, SlopmissleInlayHintProvider, SlopmissleNodeKindProvider, SlopmissleSemanticTokenProvider, SlopmissleSignatureHelpProvider } from "./slopmissle-lsp.js";
import {
  SlopmissleGeneratedModule,
  SlopmissleGeneratedSharedModule,
} from "./generated/module.js";

export interface SlopmissleServices {
  shared: LangiumSharedCoreServices;
  Slopmissle: LangiumCoreServices;
}

export interface SlopmissleLspServices {
  shared: LangiumSharedServices;
  Slopmissle: LangiumServices;
}

class SlopmissleValueConverter extends DefaultValueConverter {
  protected override runConverter(
    rule: GrammarAST.AbstractRule,
    input: string,
    cstNode: CstNode,
  ): ValueType {
    if (rule.name === "ESCAPED_ID") return input.slice(1, -1);
    if (rule.name === "BooleanLiteralValue") return input === "true";
    return super.runConverter(rule, input, cstNode);
  }
}

const SlopmissleRuntimeModule: Module<
  LangiumCoreServices,
  PartialLangiumCoreServices
> = {
  parser: {
    ValueConverter: () => new SlopmissleValueConverter(),
  },
};

const SlopmissleLspModule: Module<LangiumServices, PartialLangiumServices> = {
  lsp: {
    HoverProvider: (services) => new SlopmissleHoverProvider(services),
    CompletionProvider: (services) => new SlopmissleCompletionProvider(services),
    Formatter: () => new SlopmissleFormatter(),
    SemanticTokenProvider: (services) => new SlopmissleSemanticTokenProvider(services),
    SignatureHelp: (services) => new SlopmissleSignatureHelpProvider(services),
    InlayHintProvider: (services) => new SlopmissleInlayHintProvider(services),
    CodeActionProvider: () => new SlopmissleCodeActionProvider(),
  },
};

const SlopmissleSharedLspModule: Module<LangiumSharedServices, PartialLangiumSharedServices> = {
  lsp: {
    NodeKindProvider: () => new SlopmissleNodeKindProvider(),
  },
};

export function createSlopmissleServices(): SlopmissleServices {
  const shared = inject(
    createDefaultSharedCoreModule(EmptyFileSystem),
    SlopmissleGeneratedSharedModule,
  );
  const Slopmissle = inject(
    createDefaultCoreModule({ shared }),
    SlopmissleGeneratedModule,
    SlopmissleRuntimeModule,
  );

  shared.ServiceRegistry.register(Slopmissle);
  return { shared, Slopmissle };
}

export function createSlopmissleLspServices(
  context: DefaultSharedModuleContext,
): SlopmissleLspServices {
  const shared = inject(
    createDefaultSharedLspModule(context),
    SlopmissleGeneratedSharedModule,
    SlopmissleSharedLspModule,
  );
  const Slopmissle = inject(
    createDefaultLspModule({ shared }),
    SlopmissleGeneratedModule,
    SlopmissleRuntimeModule,
    SlopmissleLspModule,
  );

  shared.ServiceRegistry.register(Slopmissle);
  return { shared, Slopmissle };
}
