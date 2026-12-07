-- کد ملی در کل سامانه یکتا است (بین همه نقش‌ها).
-- SQLite در ایندکس یکتا، چند مقدار NULL را مجاز می‌داند؛ بنابراین کاربران قدیمی بدون کد ملی مشکلی ندارند.
CREATE UNIQUE INDEX "User_nationalId_key" ON "User"("nationalId");