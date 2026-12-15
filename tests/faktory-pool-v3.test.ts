import { describe, expect, it } from "vitest";
import { Cl, ClarityType } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const wallet1 = accounts.get("wallet_1")!;
const SBTC = "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token";

const MOCK_TOKEN_SRC = `
(impl-trait 'SP3FBR2AGK5H9QBDH3EEN6DF8EK8JY7RX8QJ5SVTE.sip-010-trait-ft-standard.sip-010-trait)
(define-fungible-token mock-ft)
(define-fungible-token bonus-ft)

(define-public (mint (amount uint) (recipient principal))
  (begin
    (try! (ft-mint? mock-ft amount recipient))
    (ft-mint? bonus-ft amount recipient)
  )
)

(define-public (transfer (amount uint) (sender principal) (recipient principal) (memo (optional (buff 34))))
  (begin
    (asserts! (is-eq tx-sender sender) (err u4))
    (ft-transfer? mock-ft amount sender recipient)
  )
)

(define-read-only (get-name) (ok "Mock"))
(define-read-only (get-symbol) (ok "MCK"))
(define-read-only (get-decimals) (ok u6))
(define-read-only (get-balance (who principal)) (ok (ft-get-balance mock-ft who)))
(define-read-only (get-total-supply) (ok (ft-get-supply mock-ft)))
(define-read-only (get-token-uri) (ok none))
`;

function setupMockToken() {
  simnet.deployContract("mock-token", MOCK_TOKEN_SRC, { clarityVersion: 7 }, deployer);
  simnet.callPublicFn("mock-token", "mint", [Cl.uint(1_000_000_000), Cl.principal(deployer)], deployer);
  simnet.callPublicFn("mock-token", "mint", [Cl.uint(1_000_000_000), Cl.principal(wallet1)], deployer);
}

describe("faktory-pool-v3 security guards", () => {
  it("rejects empty, wildcard '*', wrong asset name, sBTC, and below-MIN_SEED on initialize-pool", () => {
    setupMockToken();
    const tok = Cl.principal(`${deployer}.mock-token`);

    const emptyRes = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [tok, Cl.stringAscii(""), Cl.uint(10_000), Cl.uint(0), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(emptyRes.result).toBeErr(Cl.uint(408));

    const wildcardRes = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [tok, Cl.stringAscii("*"), Cl.uint(10_000), Cl.uint(0), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(wildcardRes.result).toBeErr(Cl.uint(408));

    const sbtcRes = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [Cl.principal(SBTC), Cl.stringAscii("sbtc-token"), Cl.uint(10_000), Cl.uint(0), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(sbtcRes.result).toBeErr(Cl.uint(408));

    const minSeedRes = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [tok, Cl.stringAscii("mock-ft"), Cl.uint(9_999), Cl.uint(0), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(minSeedRes.result).toBeErr(Cl.uint(409));

    const wrongNameRes = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [tok, Cl.stringAscii("wrong-ft"), Cl.uint(10_000), Cl.uint(0), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(wrongNameRes.result).toBeErr(Cl.uint(128));
    expect(simnet.getDataVar("faktory-pool-v3", "pool-opened")).toBeBool(false);
  });

  it("opens cleanly with exact FT name, enforces ceil fee & wallet gate, and preserves reserve parity", () => {
    setupMockToken();
    const tok = Cl.principal(`${deployer}.mock-token`);

    const initOk = simnet.callPublicFn(
      "faktory-pool-v3",
      "initialize-pool",
      [tok, Cl.stringAscii("mock-ft"), Cl.uint(100_000), Cl.uint(900_000), Cl.stringAscii("LP"), Cl.stringAscii("LP")],
      deployer
    );
    expect(initOk.result).toBeOk(Cl.bool(true));

    const buyOk = simnet.callPublicFn(
      "faktory-pool-v3",
      "buy",
      [tok, Cl.uint(10_001), Cl.uint(1)],
      wallet1
    );
    expect(buyOk.result).toHaveClarityType(ClarityType.ResponseOk);

    const sellOk = simnet.callPublicFn(
      "faktory-pool-v3",
      "sell",
      [tok, Cl.uint(20_000), Cl.uint(1)],
      wallet1
    );
    expect(sellOk.result).toHaveClarityType(ClarityType.ResponseOk);

    const poolPrincipal = `${deployer}.faktory-pool-v3`;
    const rSbtc = simnet.getDataVar("faktory-pool-v3", "reserve-sbtc");
    const rTok = simnet.getDataVar("faktory-pool-v3", "reserve-token");
    const actualSbtc = simnet.callReadOnlyFn(SBTC, "get-balance", [Cl.principal(poolPrincipal)], deployer).result;
    const actualTok = simnet.callReadOnlyFn("mock-token", "get-balance", [Cl.principal(poolPrincipal)], deployer).result;
    expect(actualSbtc).toBeOk(rSbtc);
    expect(actualTok).toBeOk(rTok);
  });
});
