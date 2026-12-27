-- アビーコレクション（face.php）で作った顔
CREATE TABLE face (
    face_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED  NOT NULL,                  -- 作った人
    member_id  INT UNSIGNED  NULL,                      -- 描かれたメンバー。メンバー以外は NULL
    name       VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL, -- メンバー以外の名前
    nickname   VARCHAR(20) NULL,
    parts      VARCHAR(2000) CHARACTER SET ascii NOT NULL, -- 整数だけの JSON（lib/face.php の FACE_FIELDS）
    is_private BOOLEAN       NOT NULL DEFAULT FALSE,    -- 1 = 作った人にだけ返す
    created_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (face_id),
    KEY idx_face_user (user_id, face_id),
    KEY idx_face_member (member_id, face_id),
    KEY idx_face_public (is_private, member_id, name, face_id),
    KEY idx_face_name (name, face_id),
    CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    -- ON UPDATE CASCADE は付けない（付けた列は下の CHECK に使えない）
    CONSTRAINT fk_face_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON DELETE CASCADE,
    CONSTRAINT chk_face_person CHECK ((member_id IS NULL) <> (name IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
