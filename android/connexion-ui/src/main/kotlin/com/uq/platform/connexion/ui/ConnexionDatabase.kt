package com.uq.platform.connexion.ui

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase

@Entity(tableName = "connexion_cache")
data class ConnexionCache(
    @PrimaryKey val key: String,
    val responseJson: String,
    val updatedAt: Long
)

@Entity(tableName = "connexion_outbox")
data class ConnexionOutbox(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val path: String,
    val requestJson: String,
    val createdAt: Long
)

@Dao
interface ConnexionDao {
    @Query("SELECT * FROM connexion_cache WHERE `key` = :key LIMIT 1")
    suspend fun cache(key: String): ConnexionCache?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun putCache(cache: ConnexionCache)

    @Insert
    suspend fun enqueue(operation: ConnexionOutbox)

    @Query("SELECT * FROM connexion_outbox ORDER BY id")
    suspend fun pending(): List<ConnexionOutbox>

    @Query("DELETE FROM connexion_outbox WHERE id = :id")
    suspend fun remove(id: Long)
}

@Database(
    entities = [ConnexionCache::class, ConnexionOutbox::class],
    version = 1,
    exportSchema = false
)
abstract class ConnexionDatabase : RoomDatabase() {
    abstract fun dao(): ConnexionDao

    companion object {
        @Volatile private var instance: ConnexionDatabase? = null

        fun get(context: Context): ConnexionDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                ConnexionDatabase::class.java,
                "uq_connexion.db"
            ).build().also { instance = it }
        }
    }
}
