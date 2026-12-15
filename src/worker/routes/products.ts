// /api/products — the merchant's catalogue. Owner from the session, never the request.
import {
  createProductInput,
  listProductsQuery,
  productImageInput,
  productImagesQuery,
  updateProductInput,
} from "@shared/schemas/product";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { AppError } from "../middleware/errors";
import { marketDepsFromEnv } from "../services/market";
import {
  createProduct,
  deleteProduct,
  getImages,
  getProductDto,
  listProducts,
  productDepsFromEnv,
  setImage,
  updateProduct,
} from "../services/products";

/** A photo is at most 200,000 characters; leave room for the JSON around it. */
const imageBodyLimit = bodyLimit({
  maxSize: 256 * 1024,
  onError: () => {
    throw new AppError(413, "too_large", "That photo is too large");
  },
});

const idParam = z.object({ id: z.uuid("Product not found") });

export const products = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", validate("query", listProductsQuery), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(await listProducts(deps, c.var.user, c.req.valid("query")));
  })
  .post("/", validate("json", createProductInput), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(await createProduct(deps, c.var.user, c.req.valid("json")), 201);
  })
  // Before "/:id" so "images" isn't read as a product id.
  .get("/images", validate("query", productImagesQuery), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    c.header("cache-control", "private, no-store");
    return c.json(await getImages(deps, c.var.user, c.req.valid("query").ids));
  })
  .get("/:id", validate("param", idParam), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(await getProductDto(deps, c.var.user, c.req.valid("param").id));
  })
  .patch("/:id", validate("param", idParam), validate("json", updateProductInput), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(
      await updateProduct(deps, c.var.user, c.req.valid("param").id, c.req.valid("json")),
    );
  })
  .delete("/:id", validate("param", idParam), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    await deleteProduct(deps, c.var.user, c.req.valid("param").id);
    return c.body(null, 204);
  })
  .put(
    "/:id/image",
    imageBodyLimit,
    validate("param", idParam),
    validate("json", productImageInput),
    async (c) => {
      const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
      const { id } = c.req.valid("param");
      return c.json(await setImage(deps, c.var.user, id, c.req.valid("json").image));
    },
  )
  .delete("/:id/image", validate("param", idParam), async (c) => {
    const deps = productDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(await setImage(deps, c.var.user, c.req.valid("param").id, null));
  });
