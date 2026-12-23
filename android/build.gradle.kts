plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.gradle) apply false
    alias(libs.plugins.compose)
}

android {
    namespace = "applet.android"
    compileSdk = 37
    defaultConfig {
        applicationId = "app.moksha.a0c2ab77babcbf67947cc"
        versionCode = 1
        versionName = "0.7.1"
        minSdk = 26
        targetSdk = 37
        manifestPlaceholders["labelSuffix"] = ""
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    flavorDimensions += "runtime"
    productFlavors {
        create("standalone") { dimension = "runtime" }
        create("lite") { dimension = "runtime"; applicationIdSuffix = ".lite" }
    }
    for (variant in listOf("liteDeveloper", "liteFixture", "liteRelease")) {
        val channel = if (variant == "liteRelease") "Release" else "Developer"
        sourceSets.maybeCreate(variant).assets.srcDir("build/generated/moksha/lite${channel}Assets")
        // The fixture build also uses Moksha (Dev), so it needs the same badge colours.
        if (variant == "liteFixture") sourceSets.getByName(variant).res.srcDir("src/liteDeveloper/res")
    }
    testBuildType = "fixture"
    buildTypes {
        create("fixture") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".fixture.dev"
            manifestPlaceholders["labelSuffix"] = " (Dev)"
            matchingFallbacks.add("release")
        }
        create("developer") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".dev"
            manifestPlaceholders["labelSuffix"] = " (Dev)"
            matchingFallbacks.add("release")
        }
    }
    buildFeatures { compose = true }
    sourceSets.getByName("main").java.srcDir("build/generated/moksha/java")
    sourceSets.getByName("main").assets.srcDir("build/generated/moksha/assets")
    sourceSets.getByName("main").assets.srcDir("build/generated/services")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
androidComponents.beforeVariants { it.enable = it.buildType in setOf("developer", "release", "fixture") }

dependencies {
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.test.runner)
    implementation("computer.nirvana.moksha:sdk-kotlin:0.11.0")
    implementation("computer.nirvana.moksha:diagnostics:0.11.0")
    add("standaloneRuntimeOnly", "computer.nirvana.moksha:provider-embedded:0.11.0")
    add("liteRuntimeOnly", "computer.nirvana.moksha:provider-shared:0.11.0")
    implementation(libs.androidx.activity)
    implementation(libs.compose.foundation)
}
