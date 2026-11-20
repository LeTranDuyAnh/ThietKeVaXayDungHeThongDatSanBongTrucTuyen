-- 1. Bảng areas
    CREATE TABLE areas (
        _id VARCHAR(255) PRIMARY KEY,
        city VARCHAR(255) NOT NULL
    );

    -- 2. Bảng categories (MỚI: Danh mục thể loại sân)
    CREATE TABLE categories (
        _id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE, 
    );

    -- 3. Bảng users
    CREATE TABLE users (
        _id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        passwordHash VARCHAR(255) NOT NULL,
        phone VARCHAR(255) NOT NULL,
        role VARCHAR(255),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- 4. Bảng vouchers
    CREATE TABLE vouchers (
        _id VARCHAR(255) PRIMARY KEY,
        code VARCHAR(255) NOT NULL UNIQUE,
        discountType VARCHAR(255) NOT NULL,
        discountValue FLOAT NOT NULL,
        minOrderValue FLOAT,
        maxDiscountAmount FLOAT,
        quantity INT NOT NULL,
        usedCount INT DEFAULT 0,
        startDate TIMESTAMP NOT NULL,
        endDate TIMESTAMP NOT NULL,
        status VARCHAR(255),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    );

    -- 5. Bảng yards (Đã cập nhật khóa ngoại categoryId liên kết đến categories)
    CREATE TABLE yards (
        _id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        categoryId VARCHAR(255) NOT NULL, -- Khóa ngoại tham chiếu bảng categories
        areaId VARCHAR(255),
        location VARCHAR(255) NOT NULL,
        priceMorning FLOAT NOT NULL,
        priceEvening FLOAT NOT NULL,
        owner VARCHAR(255) NOT NULL,
        status VARCHAR(255) NOT NULL,
        image VARCHAR(255),
        subImages VARCHAR(255),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_yards_category FOREIGN KEY (categoryId) REFERENCES categories(_id) ON DELETE CASCADE,
        CONSTRAINT fk_yards_area FOREIGN KEY (areaId) REFERENCES areas(_id) ON DELETE SET NULL,
        CONSTRAINT fk_yards_owner FOREIGN KEY (owner) REFERENCES users(_id) ON DELETE CASCADE
    );

    -- 6. Bảng sub_fields
    CREATE TABLE sub_fields (
        _id VARCHAR(255) PRIMARY KEY,
        yardId VARCHAR(255) NOT NULL,
        name VARCHAR(255) NOT NULL,
        status VARCHAR(255),
        CONSTRAINT fk_subfields_yard FOREIGN KEY (yardId) REFERENCES yards(_id) ON DELETE CASCADE
    );

    -- 7. Bảng posts
    CREATE TABLE posts (
        _id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255) NOT NULL UNIQUE,
        thumbnail VARCHAR(255),
        summary VARCHAR(255),
        content TEXT NOT NULL,
        author VARCHAR(255) NOT NULL,
        status VARCHAR(255),
        views INT DEFAULT 0,
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_posts_author FOREIGN KEY (author) REFERENCES users(_id) ON DELETE CASCADE
    );

    -- 8. Bảng bookings
    CREATE TABLE bookings (
        _id VARCHAR(255) PRIMARY KEY,
        yard VARCHAR(255) NOT NULL,
        subFieldId VARCHAR(255) NOT NULL,
        subFieldName VARCHAR(255) NOT NULL,
        customer VARCHAR(255) NOT NULL,
        date VARCHAR(255) NOT NULL,
        startTime VARCHAR(255) NOT NULL,
        endTime VARCHAR(255) NOT NULL,
        slots JSON,
        totalPrice FLOAT NOT NULL,
        status VARCHAR(255),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_bookings_yard FOREIGN KEY (yard) REFERENCES yards(_id) ON DELETE CASCADE,
        CONSTRAINT fk_bookings_subfield FOREIGN KEY (subFieldId) REFERENCES sub_fields(_id) ON DELETE CASCADE,
        CONSTRAINT fk_bookings_customer FOREIGN KEY (customer) REFERENCES users(_id) ON DELETE CASCADE
    );