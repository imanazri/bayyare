// Devnet only. Creates a test stand-in for MYRC (MYRC has no Devnet mint) and mints test tokens.
// Run locally, never in the Worker:
//
//   bun run devnet:token create                  → new mint (6 decimals, classic SPL Token program)
//   bun run devnet:token mint <mint> <wallet> 500 → mint 500 test tokens to <wallet>
//
// The mint authority and fee payer is DEVNET_TOKEN_AUTHORITY_SECRET from .dev.vars (base58 or a
// solana-keygen JSON array). Fund it with Devnet SOL first (https://faucet.solana.com). After
// `create`, put the printed mint in MYRC_MINT (wrangler.jsonc vars for deploys, .dev.vars locally).
import {
  type Address,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase58Encoder,
  getSignatureFromTransaction,
  type Instruction,
  type KeyPairSigner,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { decimalStringToBaseUnits } from "../src/shared/money/asset";
import { PAY_TOKENS } from "../src/shared/tokens";

const RPC_URL = "https://api.devnet.solana.com";
const WS_URL = "wss://api.devnet.solana.com";
const DECIMALS = PAY_TOKENS.MYRC.decimals;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function authority(): Promise<KeyPairSigner> {
  const raw = process.env.DEVNET_TOKEN_AUTHORITY_SECRET?.trim();
  if (!raw) fail("Set DEVNET_TOKEN_AUTHORITY_SECRET in .dev.vars (a Devnet-only keypair).");
  const bytes = raw.startsWith("[")
    ? Uint8Array.from(JSON.parse(raw) as number[])
    : Uint8Array.from(getBase58Encoder().encode(raw));
  if (bytes.length !== 64) fail("DEVNET_TOKEN_AUTHORITY_SECRET must be a 64-byte keypair.");
  return createKeyPairSignerFromBytes(bytes);
}

const rpc = createSolanaRpc(RPC_URL);
const rpcSubscriptions = createSolanaRpcSubscriptions(WS_URL);

async function send(payer: KeyPairSigner, instructions: Instruction[]): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const tx = await signTransactionMessageWithSigners(message);
  assertIsTransactionWithBlockhashLifetime(tx);
  await sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })(tx, {
    commitment: "confirmed",
  });
  return getSignatureFromTransaction(tx);
}

async function create() {
  const payer = await authority();
  const mint = await generateKeyPairSigner();
  const space = BigInt(getMintSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  const sig = await send(payer, [
    getCreateAccountInstruction({
      payer,
      newAccount: mint,
      lamports: rent,
      space,
      programAddress: TOKEN_PROGRAM_ADDRESS,
    }),
    getInitializeMint2Instruction({
      mint: mint.address,
      decimals: DECIMALS,
      mintAuthority: payer.address,
      freezeAuthority: null,
    }),
  ]);
  console.log(`Test MYRC mint: ${mint.address}`);
  console.log(`Decimals: ${DECIMALS} · program: SPL Token · authority: ${payer.address}`);
  console.log(`Tx: https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  console.log("Set MYRC_MINT to this address in .dev.vars and wrangler.jsonc.");
}

async function mintTo(mintArg: string, walletArg: string, amountArg: string) {
  const payer = await authority();
  let mint: Address;
  let owner: Address;
  try {
    mint = address(mintArg);
    owner = address(walletArg);
  } catch {
    fail("The mint and wallet must be Solana addresses.");
  }
  if (!/^\d+(\.\d+)?$/.test(amountArg)) fail("The amount must be a positive decimal, e.g. 500.");
  const amount = decimalStringToBaseUnits(amountArg, "MYRC");
  if (amount <= 0n) fail("The amount must be positive.");
  const [ata] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const sig = await send(payer, [
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer, owner, mint }),
    getMintToInstruction({ mint, token: ata, mintAuthority: payer, amount }),
  ]);
  console.log(`Minted ${amountArg} test MYRC to ${owner} (token account ${ata}).`);
  console.log(`Tx: https://explorer.solana.com/tx/${sig}?cluster=devnet`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "create") await create();
else if (cmd === "mint" && args.length === 3)
  await mintTo(args[0] ?? "", args[1] ?? "", args[2] ?? "");
else fail("Usage: bun run devnet:token create | mint <mint> <wallet> <amount>");
process.exit(0);
