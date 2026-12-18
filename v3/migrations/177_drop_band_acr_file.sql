-- ACRCloud での曲の検出をやめたので、使わなくなった列を消す
ALTER TABLE band DROP COLUMN acr_file_id;
