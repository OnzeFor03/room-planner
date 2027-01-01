# Өрөөний төлөвлөгч

Хувийн өрөө, байрны 3D тавилгын төлөвлөгч. Өрөөний зураг оруулж, шалны талбайг оруулаад өрөөг хэмжинэ. Дараа нь бодит дэлгүүрийн тавилга байрлуулж, бүхэл байрны 2D төлөвлөгөө болон 3D байшинг харна. Интерфейс монгол кириллээр, үнэ төгрөгөөр.

Амьд хувилбар: [https://room-planner-df26.apps.grok.bot](https://room-planner-df26.apps.grok.bot). Энэ апп хувийн. Зөвхөн эзэмшигч болон түүний нэмсэн хүмүүс нэвтэрч орно.

## Ажиллуулах

```bash
npm install
env -u DATABASE_URL npm run dev
```

`DATABASE_URL` байхгүй үед өгөгдөл `.pglite/` хавтсанд хадгалагдана.

AI функцэд `XAI_API_KEY` хэрэгтэй. Түлхүүргүй үед харьцааг гараар тохируулж, тавилгыг дүрмийн төлөвлөгч байрлуулна. Түлхүүрийг репод бүү бич.

## Технологи

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Three.js, React Three Fiber, PostgreSQL. Локал ажиллуулахад PGlite ашиглана.

## Эх сурвалж

3D тавилгын загвар CC0 1.0:
- Poly Haven: Sofa_01, sofa_02, ArmChair_01, dining_table, modern_coffee_table_01
- tevy: булангийн буйдан, ор, шкаф, сандал, ширээ, оффисын сандал, тавиур, номын тавиур, TV-ийн тавиур, чийдэн, ургамал, хивс, орны дэргэдэх ширээ, модон сандал

Хана, шал, даавууны гадаргуу болон студийн гэрэл Poly Haven-ийн CC0: oak_veneer_01, walnut_veneer, ash_veneer, rough_linen, wool_boucle, velour_velvet, brown_leather, herringbone_parquet, white_plaster_02, interior_tiles, brown_photostudio_02.

Жишээ өрөөний зураг: Paulo O, CC BY 2.0.

Дэлгэрэнгүй: `public/models/ATTRIBUTION.txt`.

---

# Room planner

A personal 3D furniture planner for a room or a whole apartment. Upload a room photo, enter the floor area, and the app estimates the room. Then place real store furniture, and view a 2D apartment plan and a 3D dollhouse. The interface is Mongolian Cyrillic, and prices are in tögrög.

Live app: [https://room-planner-df26.apps.grok.bot](https://room-planner-df26.apps.grok.bot). The app is private. Only the owner and people the owner adds can sign in and open it.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Without `DATABASE_URL`, data is stored in `.pglite/`.

The AI features need `XAI_API_KEY`. Without the key, the aspect ratio can be set by hand and furniture is placed by the rules planner. Do not commit the key.

## Stack

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Three.js, React Three Fiber, and PostgreSQL. Local runs use PGlite.

## Attributions

3D furniture models are CC0 1.0:
- Poly Haven: Sofa_01, sofa_02, ArmChair_01, dining_table, modern_coffee_table_01
- tevy: corner sofa, bed, wardrobe, chair, desk, office chair, shelf, bookcase, TV stand, lamp, plant, rug, nightstand, wooden chair

Wall, floor, and fabric textures and the studio HDRI are CC0 assets from Poly Haven: oak_veneer_01, walnut_veneer, ash_veneer, rough_linen, wool_boucle, velour_velvet, brown_leather, herringbone_parquet, white_plaster_02, interior_tiles, brown_photostudio_02.

Sample room photo: Paulo O, CC BY 2.0.

Details: `public/models/ATTRIBUTION.txt`.
