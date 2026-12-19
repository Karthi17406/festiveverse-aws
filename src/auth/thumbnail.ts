export async function thumbnail(file: File) {
  if (
    file.size > 8000000 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 180;
  const size = Math.min(bitmap.width, bitmap.height);
  canvas
    .getContext("2d")!
    .drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      180,
      180,
    );
  bitmap.close();
  const photo = canvas.toDataURL("image/jpeg", 0.72);
  if (photo.length > 32000) throw Error();
  return photo;
}
