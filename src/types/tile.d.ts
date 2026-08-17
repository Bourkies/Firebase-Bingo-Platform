import { z } from 'zod';
export declare const TileShapeSchema: z.ZodEnum<["rectangle", "triangle", "hexagon", "diamond", "polygon"]>;
export type TileShape = z.infer<typeof TileShapeSchema>;
export declare const TilePointSchema: z.ZodObject<{
    x: z.ZodNumber;
    y: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    x: number;
    y: number;
}, {
    x: number;
    y: number;
}>;
export type TilePoint = z.infer<typeof TilePointSchema>;
export declare const TileBoundsSchema: z.ZodObject<{
    x: z.ZodDefault<z.ZodNumber>;
    y: z.ZodDefault<z.ZodNumber>;
    width: z.ZodDefault<z.ZodNumber>;
    height: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    height: number;
    width: number;
    x: number;
    y: number;
}, {
    height?: number | undefined;
    width?: number | undefined;
    x?: number | undefined;
    y?: number | undefined;
}>;
export type TileBounds = z.infer<typeof TileBoundsSchema>;
/**
 * Prerequisites can be stored as:
 * - Array of Array of strings (DNF: (A AND B) OR (C AND D))
 * - Comma-separated or JSON string from legacy imports
 */
export declare const TilePrerequisitesSchema: z.ZodDefault<z.ZodUnion<[z.ZodArray<z.ZodArray<z.ZodString, "many">, "many">, z.ZodEffects<z.ZodString, any[][], string>]>>;
export type TilePrerequisites = z.infer<typeof TilePrerequisitesSchema>;
export declare const TileDefinitionSchema: z.ZodObject<{
    id: z.ZodString;
    docId: z.ZodDefault<z.ZodString>;
    name: z.ZodDefault<z.ZodString>;
    description: z.ZodDefault<z.ZodString>;
    points: z.ZodDefault<z.ZodNumber>;
    shape: z.ZodDefault<z.ZodEnum<["rectangle", "triangle", "hexagon", "diamond", "polygon"]>>;
    polygonPoints: z.ZodDefault<z.ZodArray<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
    }, {
        x: number;
        y: number;
    }>, "many">>;
    bounds: z.ZodDefault<z.ZodObject<{
        x: z.ZodDefault<z.ZodNumber>;
        y: z.ZodDefault<z.ZodNumber>;
        width: z.ZodDefault<z.ZodNumber>;
        height: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        height: number;
        width: number;
        x: number;
        y: number;
    }, {
        height?: number | undefined;
        width?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    }>>;
    rotation: z.ZodDefault<z.ZodNumber>;
    prerequisites: z.ZodDefault<z.ZodUnion<[z.ZodArray<z.ZodArray<z.ZodString, "many">, "many">, z.ZodEffects<z.ZodString, any[][], string>]>>;
    overrides: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>>;
    iconUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    wikiUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    tier: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    category: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    isCensored: z.ZodDefault<z.ZodBoolean>;
    customStyles: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
}, "strip", z.ZodTypeAny, {
    id: string;
    name: string;
    points: number;
    docId: string;
    description: string;
    shape: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon";
    polygonPoints: {
        x: number;
        y: number;
    }[];
    bounds: {
        height: number;
        width: number;
        x: number;
        y: number;
    };
    rotation: number;
    prerequisites: string[][] | any[][];
    isCensored: boolean;
    overrides?: Record<string, any> | null | undefined;
    iconUrl?: string | null | undefined;
    wikiUrl?: string | null | undefined;
    tier?: string | null | undefined;
    category?: string | null | undefined;
    customStyles?: Record<string, string> | null | undefined;
}, {
    id: string;
    name?: string | undefined;
    points?: number | undefined;
    docId?: string | undefined;
    description?: string | undefined;
    shape?: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon" | undefined;
    polygonPoints?: {
        x: number;
        y: number;
    }[] | undefined;
    bounds?: {
        height?: number | undefined;
        width?: number | undefined;
        x?: number | undefined;
        y?: number | undefined;
    } | undefined;
    rotation?: number | undefined;
    prerequisites?: string | string[][] | undefined;
    overrides?: Record<string, any> | null | undefined;
    iconUrl?: string | null | undefined;
    wikiUrl?: string | null | undefined;
    tier?: string | null | undefined;
    category?: string | null | undefined;
    isCensored?: boolean | undefined;
    customStyles?: Record<string, string> | null | undefined;
}>;
export type TileDefinition = z.infer<typeof TileDefinitionSchema>;
/**
 * Bundled tiles document stored at `events/{eventId}/board/tiles`
 * Enables single-read loading of the full board
 */
export declare const PackedTilesDocSchema: z.ZodObject<{
    eventId: z.ZodDefault<z.ZodString>;
    tiles: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodObject<{
        id: z.ZodString;
        docId: z.ZodDefault<z.ZodString>;
        name: z.ZodDefault<z.ZodString>;
        description: z.ZodDefault<z.ZodString>;
        points: z.ZodDefault<z.ZodNumber>;
        shape: z.ZodDefault<z.ZodEnum<["rectangle", "triangle", "hexagon", "diamond", "polygon"]>>;
        polygonPoints: z.ZodDefault<z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
        }, {
            x: number;
            y: number;
        }>, "many">>;
        bounds: z.ZodDefault<z.ZodObject<{
            x: z.ZodDefault<z.ZodNumber>;
            y: z.ZodDefault<z.ZodNumber>;
            width: z.ZodDefault<z.ZodNumber>;
            height: z.ZodDefault<z.ZodNumber>;
        }, "strip", z.ZodTypeAny, {
            height: number;
            width: number;
            x: number;
            y: number;
        }, {
            height?: number | undefined;
            width?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        }>>;
        rotation: z.ZodDefault<z.ZodNumber>;
        prerequisites: z.ZodDefault<z.ZodUnion<[z.ZodArray<z.ZodArray<z.ZodString, "many">, "many">, z.ZodEffects<z.ZodString, any[][], string>]>>;
        overrides: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>>;
        iconUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        wikiUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        tier: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        category: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        isCensored: z.ZodDefault<z.ZodBoolean>;
        customStyles: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        points: number;
        docId: string;
        description: string;
        shape: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon";
        polygonPoints: {
            x: number;
            y: number;
        }[];
        bounds: {
            height: number;
            width: number;
            x: number;
            y: number;
        };
        rotation: number;
        prerequisites: string[][] | any[][];
        isCensored: boolean;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }, {
        id: string;
        name?: string | undefined;
        points?: number | undefined;
        docId?: string | undefined;
        description?: string | undefined;
        shape?: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon" | undefined;
        polygonPoints?: {
            x: number;
            y: number;
        }[] | undefined;
        bounds?: {
            height?: number | undefined;
            width?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        } | undefined;
        rotation?: number | undefined;
        prerequisites?: string | string[][] | undefined;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        isCensored?: boolean | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }>>>;
    tileOrder: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    version: z.ZodDefault<z.ZodNumber>;
    updatedAt: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    version: number;
    updatedAt: number;
    eventId: string;
    tiles: Record<string, {
        id: string;
        name: string;
        points: number;
        docId: string;
        description: string;
        shape: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon";
        polygonPoints: {
            x: number;
            y: number;
        }[];
        bounds: {
            height: number;
            width: number;
            x: number;
            y: number;
        };
        rotation: number;
        prerequisites: string[][] | any[][];
        isCensored: boolean;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }>;
    tileOrder: string[];
}, {
    version?: number | undefined;
    updatedAt?: number | undefined;
    eventId?: string | undefined;
    tiles?: Record<string, {
        id: string;
        name?: string | undefined;
        points?: number | undefined;
        docId?: string | undefined;
        description?: string | undefined;
        shape?: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon" | undefined;
        polygonPoints?: {
            x: number;
            y: number;
        }[] | undefined;
        bounds?: {
            height?: number | undefined;
            width?: number | undefined;
            x?: number | undefined;
            y?: number | undefined;
        } | undefined;
        rotation?: number | undefined;
        prerequisites?: string | string[][] | undefined;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        isCensored?: boolean | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }> | undefined;
    tileOrder?: string[] | undefined;
}>;
export type PackedTilesDoc = z.infer<typeof PackedTilesDocSchema>;
