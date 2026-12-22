import { cloudWonder, productImages } from "./cloudWonder.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
  DeleteConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import { rooms, Rejection } from "./rooms.mjs";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TableName = process.env.TABLE;
const images = productImages(process.env.WONDER_BUCKET);
const ws = new ApiGatewayManagementApiClient({
  endpoint: process.env.ENDPOINT,
});
const api = rooms(
  {
    async get(pk) {
      return (
        await db.send(
          new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }),
        )
      ).Item;
    },
    async take(pk) {
      return (
        await db.send(
          new DeleteCommand({
            TableName,
            Key: { pk },
            ReturnValues: "ALL_OLD",
          }),
        )
      ).Attributes;
    },
    async put(Item, rev) {
      try {
        await db.send(
          new PutCommand({
            TableName,
            Item,
            ...(rev === 0
              ? { ConditionExpression: "attribute_not_exists(pk)" }
              : rev
                ? {
                    ConditionExpression: "rev = :v",
                    ExpressionAttributeValues: { ":v": rev },
                  }
                : {}),
          }),
        );
        return true;
      } catch (e) {
        if (e.name === "ConditionalCheckFailedException") return false;
        throw e;
      }
    },
  },
  async (ConnectionId, data) => {
    try {
      await ws.send(
        new PostToConnectionCommand({
          ConnectionId,
          Data: Buffer.from(JSON.stringify(data)),
        }),
      );
    } catch (e) {
      if (e.name !== "GoneException") console.warn("Delivery failed", e.name);
    }
  },
);
export async function handler(event) {
  const { routeKey, connectionId, authorizer } = event.requestContext;
  const headers = {
    "Access-Control-Allow-Origin": process.env.ORIGIN,
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };
  try {
    if (event.body?.length > 40000 || event.isBase64Encoded)
      throw new Rejection("Invalid payload");
    const b = JSON.parse(event.body || "{}");
    if (!b || typeof b !== "object") throw new Rejection("Invalid payload");
    if (event.body?.length > 1024 && (connectionId || b.op !== "wonder"))
      throw new Rejection("Invalid payload");
    if (connectionId) {
      await api.socket(
        routeKey,
        connectionId,
        routeKey === "$connect" ? event.queryStringParameters || {} : b,
      );
      return { statusCode: 200 };
    }
    if (!process.env.CLIENT || authorizer?.claims?.aud !== process.env.CLIENT)
      throw new Rejection("Unauthorized");
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(
        b.op === "wonder"
          ? await cloudWonder(
              db,
              TableName,
              authorizer.claims,
              b,
              api.refreshGifts,
              images,
            )
          : await api.request(authorizer.claims, b),
      ),
    };
  } catch (e) {
    if (connectionId && routeKey === "$default")
      await ws
        .send(new DeleteConnectionCommand({ ConnectionId: connectionId }))
        .catch(() => {});
    const invalid = e instanceof Rejection || e instanceof SyntaxError;
    if (!invalid)
      console.error(
        "Request failed",
        routeKey || "rest",
        e.name,
        String(e.message).slice(0, 200),
        String(e.stack).split("\n")[1]?.trim(),
      );
    return {
      statusCode: invalid ? 403 : 500,
      headers,
      body: JSON.stringify({
        error: e instanceof Rejection ? e.message : "Request failed",
      }),
    };
  }
}
